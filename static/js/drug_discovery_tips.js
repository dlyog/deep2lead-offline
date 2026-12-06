/**
 * drug_discovery_tips.js
 * Pre-baked drug discovery briefing cards. Loaded at page start and cached
 * by the service worker — zero network cost when the waiting room triggers.
 */
window.GC_DISCOVERY_TIPS = [
  {
    category: "HOW MAMMAL WORKS",
    icon: "🤖",
    title: "Chief Commander is an AI trained on millions of drug-protein pairs",
    body: "MAMMAL (Molecular Attentive Multi-Modal Affinity Learner) reads both your molecule's SMILES and the target protein's amino-acid sequence simultaneously — like matching a key's shape to a lock's internal geometry — to predict binding affinity in kilocalories per mole.",
    fact: "pKd > 7 means 1 in 10 million molecules bind at that concentration.",
  },
  {
    category: "BINDING AFFINITY",
    icon: "🔑",
    title: "Why binding affinity is the #1 drug metric",
    body: "A drug that doesn't bind its target can't work. Ki (inhibition constant) and pKd (negative log of dissociation constant) measure how tightly your molecule grips the target pocket. Every 1-unit increase in pKd = 10× stronger binding.",
    fact: "Aspirin binds COX-2 with Ki ≈ 1 µM — yours might do better.",
  },
  {
    category: "LIPINSKI'S RULE OF 5",
    icon: "💊",
    title: "Lipinski's Rule of 5 — the oral drug survival filter",
    body: "Christopher Lipinski at Pfizer noticed most oral drugs share 4 properties: molecular weight < 500 Da, logP < 5, H-bond donors ≤ 5, H-bond acceptors ≤ 10. Molecules that pass all four are more likely to survive digestion and reach the bloodstream.",
    fact: "Ibuprofen passes all 4 rules. Taxol (cancer drug) fails 3 — it's given by IV.",
  },
  {
    category: "WHAT IS QED?",
    icon: "📊",
    title: "QED — Quantitative Estimate of Drug-likeness",
    body: "QED (0–1) combines eight molecular properties — MW, logP, H-bond donors/acceptors, PSA, rotatable bonds, aromaticity, and alerts — into one score. Think of it as a composite attractiveness rating. QED > 0.6 is considered strongly drug-like.",
    fact: "Caffeine: QED 0.53. Ibuprofen: QED 0.73. Aspirin: QED 0.55.",
  },
  {
    category: "DRUG DISCOVERY TIMELINE",
    icon: "⏱️",
    title: "A real drug takes 10–15 years and $1–2 billion to reach patients",
    body: "Target identification → Hit discovery → Lead optimization → Pre-clinical → Phase I/II/III trials → FDA review. Your simulation compresses the hit discovery and lead optimization phases into seconds. Computational screening has cut early-stage timelines by 40%.",
    fact: "Only 1 in 10,000 screened compounds becomes an approved drug.",
  },
  {
    category: "SMILES NOTATION",
    icon: "🧬",
    title: "SMILES — how chemists describe molecules in a single line of text",
    body: "Simplified Molecular Input Line Entry System turns a 3D molecule into a readable string. Atoms are letters (C=carbon, N=nitrogen, O=oxygen), bonds are implied by adjacency, branches use parentheses, and rings use matching numbers. CC(=O)Oc1ccccc1C(=O)O is aspirin.",
    fact: "The entire known chemical space has ~10⁶⁰ possible drug-like molecules.",
  },
  {
    category: "SAScore",
    icon: "⚗️",
    title: "SAScore — how hard is your molecule to synthesize?",
    body: "Synthetic Accessibility Score (1 = trivial, 10 = impossible) estimates whether a chemist can actually make your molecule in a lab. Scores below 3 are easily synthesized. Above 6 usually means exotic chemistry, rare reagents, or multi-week synthesis routes.",
    fact: "Most approved drugs score 1–4. Your target is below 4.",
  },
  {
    category: "THE ACTIVE SITE",
    icon: "🎯",
    title: "The binding pocket — why shape matters as much as chemistry",
    body: "Proteins fold into specific 3D shapes. Drug targets have a cavity (active site or allosteric site) where a natural ligand normally fits. Your molecule must match this pocket's shape, charge, and hydrophobicity. A 1 ångström misfit can drop binding 100×.",
    fact: "1 ångström = 0.0000001 mm — the width of a single atom.",
  },
  {
    category: "SCAFFOLD EVOLUTION",
    icon: "🧪",
    title: "Why Deep2Lead mutates your best molecule instead of starting fresh",
    body: "Medicinal chemists use scaffold hopping — keeping the core structure that binds and modifying the periphery to improve properties. Deep2Lead's AI does the same: it uses your best confirmed SMILES as the seed for the next generation of candidates, like directed evolution.",
    fact: "This is how Gleevec (imatinib) was found — 10 years of scaffold optimization.",
  },
  {
    category: "INFLUENZA NEURAMINIDASE",
    icon: "🦠",
    title: "Your target: Influenza Neuraminidase (NA) — the virus escape engine",
    body: "NA sits on the flu virus surface and cleaves sialic acid, releasing new virions to infect neighboring cells. Without NA, the virus gets stuck on the first cell. Oseltamivir (Tamiflu) blocks NA's active site — your molecule is trying to do the same or better.",
    fact: "Tamiflu reduces flu duration by ~1 day if taken within 48 hours of symptoms.",
  },
  {
    category: "COMPOSITE SCORE",
    icon: "🏆",
    title: "What your composite score actually measures",
    body: "Deep2Lead's composite = 0.55 × MAMMAL_binding_score + 0.45 × RDKit_score. MAMMAL predicts true protein-ligand affinity; RDKit captures drug-likeness (QED, logP, SA). The 55/45 split reflects real drug programs: affinity matters most, but a drug that can't be made or absorbed is useless.",
    fact: "Composite > 0.65 = beating the known reference drug in this simulation.",
  },
  {
    category: "LEAD OPTIMIZATION",
    icon: "🔬",
    title: "What lead optimization chemists do all day",
    body: "Once a hit compound is found, chemists systematically modify it: add a methyl group here (+logP), swap a phenyl for a pyridine (+solubility), remove a H-bond donor (-membrane permeability penalty). Each change is tested in assays. The AI deck in Deep2Lead mimics this process.",
    fact: "An average lead optimization campaign tests 1,000–5,000 analogs.",
  },
];
