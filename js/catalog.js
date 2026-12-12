// One inventory for the landing picker and lazy course loader. A file with
// just day titles is not a course. Translator supports every distinct pair.
const CL_CATALOG = (() => {
  const languages = 'en fr es pt el sq it ja de ko nl ru zh ar hi tr pl th sw vi id'.split(' ');
  const courses = {
    ar: 'de el en es fr hi it ja ko nl pl pt ru sq tr zh'.split(' '),
    de: 'ar el en es fr hi it ja ko nl pl pt ru sq tr zh'.split(' '),
    el: 'ar de en es fr hi it ja ko nl pl pt ru sq sw tr zh'.split(' '),
    en: 'ar de el es fr hi it ja ko nl pl pt ru sq tr zh'.split(' '),
    es: 'ar de el en fr hi it ja ko nl pl pt ru sq tr zh'.split(' '),
    fr: 'ar de el en es hi it ja ko nl pl pt ru sq tr zh'.split(' '),
    hi: 'de el en es fr it ja ko nl pl pt ru sq zh'.split(' '),
    id: 'pl'.split(' '),
    it: 'ar de el en es fr hi ja ko pl pt ru sq sw tr zh'.split(' '),
    ja: 'ar de el en es fr hi it ko nl pl pt ru sq tr zh'.split(' '),
    ko: 'ar de el en es fr hi it ja nl pl pt ru sq tr zh'.split(' '),
    nl: 'ar de el en es fr hi it ja ko pl pt ru sq tr zh'.split(' '),
    pl: 'ar de el en es fr hi id it ja ko nl pt ru sq sw tr zh'.split(' '),
    pt: 'ar de el en es fr hi it ja ko nl pl ru sq sw tr zh'.split(' '),
    ru: 'ar de el en es fr hi it ja ko nl pl pt sq tr zh'.split(' '),
    sq: 'ar de el en es fr hi it ja ko nl pl pt ru tr zh'.split(' '),
    sw: 'it pl pt sq'.split(' '),
    tr: 'ar de el en es fr it ja ko nl pt ru sq zh'.split(' '),
    zh: 'ar de el en es fr hi it ja ko nl pl pt ru sq tr'.split(' '),
  };
  // These legacy syllabuses still have complete conversations.
  const dialoguesOnly = 'en-sw es-sw fr-sw pl-th pl-vi sw-de sw-en sw-es sw-fr th-pl tr-pl vi-pl'.split(' ');
  function canTranslate(key) {
    const [src, tgt, ...rest] = String(key).split('-');
    return !rest.length && src !== tgt && languages.includes(src) && languages.includes(tgt);
  }
  function hasCourse(key) {
    const [src, tgt] = String(key).split('-');
    return canTranslate(key) && !!courses[src]?.includes(tgt);
  }
  function resolve(raw) {
    const key = raw && !raw.includes('-') ? 'en-' + raw : raw;
    return canTranslate(key) ? key : 'en-fr';
  }
  return { languages, courses, dialoguesOnly, canTranslate, hasCourse, resolve };
})();
