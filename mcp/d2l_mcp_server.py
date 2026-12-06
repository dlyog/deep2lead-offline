#!/usr/bin/env python3
"""Deep2Lead offline MCP server — design a molecule with Claude, score it here.

Lets a local Claude (Claude Desktop, Claude Code, any MCP client) take part in
the Discovery Arena challenge: it proposes candidate SMILES for a disease
target, this server scores them against the same criteria the game uses, and
the best one goes on a local leaderboard.

WHAT THIS IS, AND IS NOT
------------------------
This is a teaching and competition tool for a conference, and it runs entirely
on the machine it is started on -- no network, no model, no GPU.

  * Scoring here is **cheminformatics, not a binding prediction.** RDKit
    computes drug-likeness (QED), synthetic accessibility, Lipinski and
    structural alerts; those are real, deterministic calculations.
  * **Binding affinity is not computed offline.** The live Deep2Lead pipeline
    predicts pKd with IBM MAMMAL; that stage needs the server. What this tool
    gives instead is the nearest analogue in the bundled corpus and *its*
    stored pKd, clearly labelled -- a reference point, never a prediction for
    your molecule.
  * Nothing here is wet-lab evidence. A predicted binder is a hypothesis until
    a laboratory measures it. No scores here are medical advice.

The targets are standard, published drug-discovery targets with approved drugs
already on the market -- influenza neuraminidase (oseltamivir), SARS-CoV-2 main
protease (nirmatrelvir), HIV-1 protease, EGFR, BRAF, SIRT1. The exercise is
inhibitor design: finding molecules that *block* these proteins, which is what
every antiviral and targeted cancer drug does. This server returns molecular
descriptors only. It does not provide synthesis routes.
"""
from __future__ import annotations

import json
import pathlib
import sys
from datetime import datetime, timezone

from mcp.server.mcpserver import MCPServer

HERE = pathlib.Path(__file__).resolve().parent
POOL_PATH = HERE.parent / "data" / "pool.json"
SUBMISSIONS = HERE / "submissions.json"

# ----------------------------------------------------------------- rdkit ---
# Imported lazily and reported honestly: without it this server can still list
# targets and take submissions, but it must not pretend to compute chemistry.
_RD = {}
_POOL = {}


def _rdkit():
    # Guard on a key this function sets, not on the dict being non-empty:
    # sharing one cache with the dataset made whichever tool ran first win.
    if _RD.get("Chem"):
        return _RD
    try:
        from rdkit import Chem, RDLogger
        from rdkit.Chem import AllChem, Crippen, Descriptors, QED
        from rdkit.Chem import DataStructs, FilterCatalog
    except ImportError as exc:
        raise RuntimeError(
            "RDKit is not installed in the environment running this server. "
            "Install it with:  pip install rdkit   (Python 3.11-3.13). "
            "Target listing and submissions work without it; molecule "
            "evaluation does not."
        ) from exc
    RDLogger.DisableLog("rdApp.*")

    # The SA score ships in RDKit's contrib tree rather than the main package.
    sascorer = None
    try:
        import os
        from rdkit.Chem import RDConfig
        sys.path.append(os.path.join(RDConfig.RDContribDir, "SA_Score"))
        import sascorer  # type: ignore
    except Exception:
        pass

    params = FilterCatalog.FilterCatalogParams()
    params.AddCatalog(FilterCatalog.FilterCatalogParams.FilterCatalogs.PAINS)
    _RD.update(Chem=Chem, AllChem=AllChem, Crippen=Crippen,
               Descriptors=Descriptors, QED=QED, DataStructs=DataStructs,
               sascorer=sascorer, pains=FilterCatalog.FilterCatalog(params))
    return _RD


def _pool():
    if not POOL_PATH.is_file():
        raise RuntimeError(f"molecule dataset not found at {POOL_PATH}")
    if "data" not in _POOL:
        _POOL["data"] = json.loads(POOL_PATH.read_text(encoding="utf-8"))
    return _POOL["data"]


def _target(target_id: str) -> dict:
    for t in _pool().get("targets", []):
        if t["id"] == target_id:
            return t
    ids = ", ".join(t["id"] for t in _pool().get("targets", []))
    raise ValueError(f"unknown target '{target_id}'. Available: {ids}")


def _fp(mol):
    rd = _rdkit()
    return rd["AllChem"].GetMorganFingerprintAsBitVect(mol, 2, nBits=2048)


# The game's preliminary score: the one computable without a binding model.
# Weights copied from gemmacure-v2 game_service._compute_composite so a
# candidate scored here and a candidate scored in the game are comparable.
def _composite(qed: float, sas: float, tanimoto: float, lipinski: bool) -> float:
    sas_norm = 1.0 - (sas - 1.0) / 9.0
    raw = 0.45 * qed + 0.30 * sas_norm + 0.15 * tanimoto + (0.10 if lipinski else 0.0)
    return round(min(1.0, max(0.0, raw)), 4)


server = MCPServer(
    name="deep2lead-offline",
    instructions=(
        "Offline molecule-design challenge for the Deep2Lead Discovery Arena. "
        "Propose candidate SMILES for a published drug target, score them with "
        "evaluate_molecule, iterate, then submit_candidate your best. "
        "Scoring is RDKit cheminformatics plus a nearest-analogue lookup in a "
        "bundled dataset; binding affinity is NOT predicted offline and no "
        "result here is laboratory evidence. Report molecules and scores only "
        "-- this exercise does not involve synthesis procedures."
    ),
)


@server.tool(
    description="List the disease targets available in this offline build, "
                "with the score each one's known drug achieves and the bar a "
                "candidate has to beat."
)
def list_targets() -> str:
    out = []
    for t in _pool().get("targets", []):
        out.append({
            "target_id": t["id"],
            "name": t["name"],
            "disease": t.get("disease", ""),
            "known_drug_score": t.get("known_drug_score"),
            "bar_to_beat": t.get("win_threshold"),
            "molecules_in_dataset": t.get("n_molecules"),
        })
    return json.dumps({"targets": out}, indent=2)


@server.tool(
    description="Full detail for one target: what the protein does, its UniProt "
                "id, the known drug's SMILES and score, and the bar to beat. "
                "Call this before proposing molecules."
)
def describe_target(target_id: str) -> str:
    t = _target(target_id)
    return json.dumps({
        "target_id": t["id"],
        "name": t["name"],
        "disease": t.get("disease", ""),
        "uniprot_id": t.get("uniprot_id", ""),
        "what_it_does": t.get("plain_english", ""),
        "known_drug_smiles": t.get("starter_smiles", ""),
        "known_drug_score": t.get("known_drug_score"),
        "bar_to_beat": t.get("win_threshold"),
        "how_scoring_works": (
            "The score is a composite: 0.45 x QED (drug-likeness) + 0.30 x "
            "normalised synthetic accessibility + 0.15 x Tanimoto similarity to "
            "the known drug + 0.10 if it passes Lipinski. Beating the bar means "
            "a better composite than the known drug by a margin. Binding "
            "affinity is a separate, model-predicted stage that only runs "
            "online; it is not part of this offline score."
        ),
        "task": (
            "Design a small-molecule inhibitor of this protein -- a molecule "
            "that blocks it. That is what the approved drug listed above does."
        ),
    }, indent=2)


@server.tool(
    description="Score a candidate SMILES against a target. Returns RDKit "
                "drug-likeness properties, structural alerts, the composite "
                "score the game uses, and the most similar molecule in the "
                "bundled dataset for reference. Binding affinity is not "
                "predicted offline."
)
def evaluate_molecule(smiles: str, target_id: str = "influenza_na") -> str:
    rd = _rdkit()
    t = _target(target_id)
    mol = rd["Chem"].MolFromSmiles(smiles)
    if mol is None:
        return json.dumps({
            "valid": False,
            "error": "RDKit could not parse that SMILES string.",
            "hint": "Check ring closures, valences and bracket atoms.",
        }, indent=2)

    canonical = rd["Chem"].MolToSmiles(mol)
    qed = round(float(rd["QED"].qed(mol)), 4)
    mw = round(float(rd["Descriptors"].MolWt(mol)), 2)
    logp = round(float(rd["Crippen"].MolLogP(mol)), 3)
    tpsa = round(float(rd["Descriptors"].TPSA(mol)), 2)
    hbd = int(rd["Descriptors"].NumHDonors(mol))
    hba = int(rd["Descriptors"].NumHAcceptors(mol))
    rot = int(rd["Descriptors"].NumRotatableBonds(mol))
    sas = round(float(rd["sascorer"].calculateScore(mol)), 3) if rd["sascorer"] else None

    violations = sum([mw > 500, logp > 5, hbd > 5, hba > 10])
    lipinski_pass = violations <= 1

    # The similarity term is 15% of the composite, so a reference molecule that
    # fails to parse must be reported, not silently scored as zero similarity.
    ref_smiles = t.get("starter_smiles", "") or ""
    known = rd["Chem"].MolFromSmiles(ref_smiles)
    tanimoto, ref_warning = 0.0, None
    if known is not None:
        tanimoto = round(float(rd["DataStructs"].TanimotoSimilarity(
            _fp(mol), _fp(known))), 4)
    else:
        ref_warning = (f"This target's reference molecule ({ref_smiles!r}) does "
                       "not parse, so the similarity term scored 0 and the "
                       "composite below is depressed by up to 0.15. Report this.")

    composite = _composite(qed, sas if sas is not None else 5.0,
                           tanimoto, lipinski_pass)

    alerts = [e.GetDescription() for e in rd["pains"].GetMatches(mol)]

    # Nearest analogue: a reference point from molecules already scored by the
    # real pipeline. It is NOT a prediction for the submitted molecule.
    best, best_sim = None, -1.0
    probe = _fp(mol)
    for m in _pool().get("pools", {}).get(target_id, []):
        cand = rd["Chem"].MolFromSmiles(m["s"])
        if cand is None:
            continue
        sim = rd["DataStructs"].TanimotoSimilarity(probe, _fp(cand))
        if sim > best_sim:
            best, best_sim = m, sim

    return json.dumps({
        "valid": True,
        "canonical_smiles": canonical,
        "target": {"id": t["id"], "name": t["name"],
                   "bar_to_beat": t.get("win_threshold"),
                   "known_drug_score": t.get("known_drug_score")},
        "properties": {
            "qed_drug_likeness": qed, "molecular_weight": mw, "logp": logp,
            "tpsa": tpsa, "h_bond_donors": hbd, "h_bond_acceptors": hba,
            "rotatable_bonds": rot, "synthetic_accessibility_1_easy_10_hard": sas,
            "lipinski_violations": violations, "lipinski_pass": lipinski_pass,
            "tanimoto_to_known_drug": tanimoto,
        },
        "reference_molecule_used": ref_smiles,
        "reference_warning": ref_warning,
        "structural_alerts": alerts or "none flagged (PAINS filter)",
        "composite_score": composite,
        "clears_bar": composite >= (t.get("win_threshold") or 1.0),
        "nearest_known_analogue": ({
            "smiles": best["s"],
            "tanimoto_to_your_molecule": round(float(best_sim), 4),
            "its_predicted_pkd": best.get("p"),
            "its_composite_score": best.get("c"),
            "caveat": ("This is a different molecule from the bundled dataset. "
                       "Its pKd is an IBM MAMMAL model estimate for ITSELF, not "
                       "a prediction for your molecule, and not a measurement."),
        } if best else None),
        "binding_affinity": (
            "Not computed. Predicting pKd needs the IBM MAMMAL model, which "
            "runs on the online Deep2Lead service, not in this offline build."
        ),
        "disclaimer": (
            "Computational estimates for a teaching exercise. Not medical "
            "advice, not clinical validation, not laboratory evidence."
        ),
    }, indent=2)


@server.tool(
    description="Submit your best candidate to the local challenge "
                "leaderboard. Scores it first and rejects anything RDKit "
                "cannot parse. Writes to a file beside this server; nothing "
                "leaves the machine."
)
def submit_candidate(smiles: str, team_name: str,
                     target_id: str = "influenza_na",
                     rationale: str = "") -> str:
    scored = json.loads(evaluate_molecule(smiles, target_id))
    if not scored.get("valid"):
        return json.dumps({"accepted": False, "reason": scored.get("error")}, indent=2)

    rows = []
    if SUBMISSIONS.is_file():
        try:
            rows = json.loads(SUBMISSIONS.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            rows = []
    rows.append({
        "team": team_name,
        "target_id": target_id,
        "smiles": scored["canonical_smiles"],
        "composite_score": scored["composite_score"],
        "qed": scored["properties"]["qed_drug_likeness"],
        "sas": scored["properties"]["synthetic_accessibility_1_easy_10_hard"],
        "lipinski_pass": scored["properties"]["lipinski_pass"],
        "structural_alerts": scored["structural_alerts"],
        "rationale": rationale,
        "submitted_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
    })
    SUBMISSIONS.write_text(json.dumps(rows, indent=2), encoding="utf-8")

    same = sorted([r for r in rows if r["target_id"] == target_id],
                  key=lambda r: r["composite_score"], reverse=True)
    rank = next(i for i, r in enumerate(same, 1)
                if r["smiles"] == scored["canonical_smiles"]
                and r["team"] == team_name)
    return json.dumps({
        "accepted": True, "team": team_name,
        "composite_score": scored["composite_score"],
        "clears_bar": scored["clears_bar"],
        "rank_on_this_target": rank, "entries_on_this_target": len(same),
        "saved_to": str(SUBMISSIONS),
    }, indent=2)


@server.tool(description="Show the local challenge leaderboard.")
def list_submissions(target_id: str = "") -> str:
    if not SUBMISSIONS.is_file():
        return json.dumps({"entries": [], "note": "no submissions yet"}, indent=2)
    rows = json.loads(SUBMISSIONS.read_text(encoding="utf-8"))
    if target_id:
        rows = [r for r in rows if r["target_id"] == target_id]
    rows.sort(key=lambda r: r["composite_score"], reverse=True)
    return json.dumps({"entries": rows[:25], "total": len(rows)}, indent=2)


if __name__ == "__main__":
    server.run(transport="stdio")
