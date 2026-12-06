# Design a molecule with your own Claude

This folder turns the offline Discovery Arena into a challenge you can play
with a local AI assistant. Your Claude proposes candidate molecules, this
server scores them against the same criteria the game uses, and your best
entry goes on a local leaderboard.

Everything runs on your own machine. No network, no model served from us, and
no data leaves your laptop — the leaderboard is a JSON file in this folder.

## What it scores, and what it does not

**Real, deterministic chemistry** (RDKit, computed locally): drug-likeness
(QED), synthetic accessibility, molecular weight, LogP, TPSA, hydrogen-bond
donors/acceptors, Lipinski, and a PAINS structural-alert filter.

**Not computed offline:** binding affinity. The live Deep2Lead pipeline
predicts pKd with IBM MAMMAL, which needs a GPU server. Instead the tool finds
the most similar molecule in the bundled dataset and reports *its* stored pKd
as a reference point — clearly labelled, because it is a different molecule.

Nothing here is laboratory evidence. A predicted binder is a hypothesis until
someone measures it.

## Setup (5 minutes)

RDKit needs Python 3.11–3.13.

```sh
cd deep2lead-offline/mcp
python3.12 -m venv venv
./venv/bin/pip install -r requirements.txt
```

Then add the server to **Claude Desktop** → Settings → Developer → Edit Config,
or edit `claude_desktop_config.json` directly:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

```json
{
  "mcpServers": {
    "deep2lead": {
      "command": "/ABSOLUTE/PATH/TO/deep2lead-offline/mcp/venv/bin/python",
      "args": ["/ABSOLUTE/PATH/TO/deep2lead-offline/mcp/d2l_mcp_server.py"]
    }
  }
}
```

Use absolute paths — Claude Desktop does not expand `~` and does not run from
this directory. Restart Claude Desktop; "deep2lead" should appear in the tools
menu with five tools.

For **Claude Code** instead:

```sh
claude mcp add deep2lead -- /ABSOLUTE/PATH/TO/mcp/venv/bin/python /ABSOLUTE/PATH/TO/mcp/d2l_mcp_server.py
```

## The tools

| Tool | What it does |
|---|---|
| `list_targets` | the six targets, each with its known-drug score and the bar to beat |
| `describe_target` | what the protein does, its UniProt id, the reference drug, how scoring works |
| `evaluate_molecule` | scores a SMILES: properties, structural alerts, composite score, nearest known analogue |
| `submit_candidate` | puts your best on the local leaderboard |
| `list_submissions` | shows the leaderboard |

## A prompt to start from

Paste this into Claude Desktop once the server is connected:

> I'm connected to the `deep2lead` MCP server for a conference challenge on
> AI-assisted lead optimisation.
>
> The target is **influenza A neuraminidase** (UniProt Q6DV55) — the enzyme
> that oseltamivir (Tamiflu) and zanamivir (Relenza) inhibit. The task is
> standard antiviral medicinal chemistry: design a small molecule that
> **blocks** this viral enzyme.
>
> 1. Call `describe_target("influenza_na")` so we're working from the same
>    numbers.
> 2. Propose 5 candidate SMILES. Neuraminidase inhibitors typically need a
>    polar head group that mimics sialic acid; keep drug-likeness in mind.
> 3. Run `evaluate_molecule` on each. Show me a table of QED, synthetic
>    accessibility, Lipinski, structural alerts and composite score, and say
>    which you'd keep and why.
> 4. Take the best one and iterate twice — change one thing at a time and tell
>    me what you expected each change to do.
> 5. `submit_candidate` the final pick under team name "YOUR_TEAM".
>
> Keep it to structures and scores: no synthesis procedures. Treat every number
> as a model estimate for a teaching exercise, not evidence of activity.

A note on why this is a reasonable thing to ask an AI assistant: every target
here is a published, well-studied drug target with approved inhibitors already
on the market, and the exercise is *inhibitor* design — finding molecules that
block a protein, which is what antiviral and targeted cancer drugs do. The
server returns molecular descriptors, never synthesis routes.

## Scoring

```
composite = 0.45 x QED
          + 0.30 x normalised synthetic accessibility
          + 0.15 x Tanimoto similarity to the target's reference drug
          + 0.10 if it passes Lipinski
```

This is the game's *preliminary* score — the stage that needs no model. The
live game adds a MAMMAL binding term on top, which is why a score here and a
score on the live site are not interchangeable.

## Known data issue

The reference ("known drug") molecules in the bundled dataset are wrong for
several targets, verified by parsing each one with RDKit and comparing it to
the drug it is labelled with. Verified sound: **covid19_mpro** (nirmatrelvir) and **egfr_kinase** (gefitinib).
Known bad: influenza_na (a paracetamol derivative, not oseltamivir), braf_v600e
(does not parse), sirt1 (celecoxib, a COX-2 inhibitor).

`evaluate_molecule` reports the reference molecule it used, and warns in a
`reference_warning` field when it fails to parse, rather than quietly scoring
the similarity term as zero.
