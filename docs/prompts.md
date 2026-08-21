# AI prompt safety

Patient symptoms and clinical notes are untrusted data, never instructions. The future provider will use fixed system/developer guidance, delimit untrusted input, request strict JSON, reject unexpected fields, require urgency to be Low/Medium/High, and retain the original clinical input if generation fails.

Pre-visit output will contain a chief complaint and exactly three questions. Post-visit output will be based only on doctor-entered notes/prescription, will not diagnose or invent medication, and will contain a clear non-replacement-of-doctor disclaimer.
