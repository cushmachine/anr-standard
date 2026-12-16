// Unified deterministic 0-100 public rubric scoring for anr-standard (MIT).
import commerceRubric from '../rubrics/physical-commerce.json' with { type: 'json' };
import softwareRubric from '../rubrics/software-api.json' with { type: 'json' };

export function getRubric(offeringType = 'software_api') {
  return offeringType === 'physical_commerce' ? commerceRubric : softwareRubric;
}

export function getPublicSections(offeringType = 'software_api') {
  return getRubric(offeringType).sections.filter((s) => s.tier === 'public');
}

export function getPublicCheckIds(offeringType = 'software_api') {
  return getPublicSections(offeringType).flatMap((s) => s.checks.map((c) => c.id));
}

export function computePublicScores(checklist = {}, offeringType = 'software_api') {
  const sections = getPublicSections(offeringType);
  const sectionScores = {};
  let passed = 0;
  let failed = 0;
  let unknown = 0;
  let total = 0;

  for (const sec of sections) {
    let secPass = 0;
    for (const c of sec.checks) {
      total++;
      const v = checklist[c.id];
      if (v === true) {
        passed++;
        secPass++;
      } else if (v === false) {
        failed++;
      } else {
        unknown++;
      }
    }
    sectionScores[sec.id] = sec.checks.length > 0 ? Math.round((secPass / sec.checks.length) * 100) : 0;
  }

  return {
    score: total > 0 ? Math.round((passed / total) * 100) : 0,
    sectionScores,
    passed,
    failed,
    unknown,
    total,
  };
}
