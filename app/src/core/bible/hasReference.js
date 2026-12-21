// Match standalone references in prose without treating part of another
// book name or a longer verse number as the same passage.
export function hasReference(text, reference) {
  const normalize = value => String(value).toLowerCase().trim().replace(/\s+/g, ' ').replace(/\s*:\s*/g, ':');
  const question = normalize(text);
  const ref = normalize(reference);
  if (!ref) return false;
  for (let pos = question.indexOf(ref); pos !== -1; pos = question.indexOf(ref, pos + 1)) {
    const before = question.slice(0, pos);
    const after = question.slice(pos + ref.length);
    if (/\w$/.test(before) || /^\w/.test(after)) continue;
    if (/^(john|kings|chronicles|samuel|corinthians|timothy|thessalonians|peter) /.test(ref) &&
        /\b(?:[123]|i{1,3}|first|second|third) $/.test(before)) continue;
    return true;
  }
  return false;
}
