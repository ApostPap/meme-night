import { imageUrl } from '../lib/config';

const sizeFor = (text) => (text.length > 90 ? 'is-longer' : text.length > 45 ? 'is-long' : '');

const GREEK = /[Ͱ-Ͽἀ-῿]/;
const DIALYTIKA = { ι: 'ϊ', υ: 'ϋ', Ι: 'Ϊ', Υ: 'Ϋ' };

/**
 * Greek in capitals drops its accents ("Όταν" -> "ΟΤΑΝ"), which CSS uppercase doesn't reliably do.
 * An accent that kept two vowels apart ("τσάι") becomes a diaeresis ("ΤΣΑΪ") so it still reads right.
 */
export function memeCase(text) {
  if (!GREEK.test(text)) return { text, lang: undefined };
  const upper = text
    .replace(/([άέόύήΆΈΌΎΉ])([ιυΙΥ])/g, (_, accented, vowel) => accented + DIALYTIKA[vowel])
    .normalize('NFD')
    .replace(/́/g, '')
    .normalize('NFC')
    .toLocaleUpperCase('el');
  return { text: upper, lang: 'el' };
}

/**
 * A photo card: the image in a white print border, with the caption set as classic meme text.
 * `maxHeight` is any CSS length; the width follows the photo's own aspect ratio.
 * `as` overrides the element, e.g. 'span' when the meme sits inside another button.
 */
export function Meme({ photo, caption, maxHeight = '60vh', className = '', onClick, label, as }) {
  const ratio = photo?.w && photo?.h ? photo.w / photo.h : 4 / 3;
  const Tag = as ?? (onClick ? 'button' : 'figure');
  const shown = caption ? memeCase(caption) : null;
  return (
    <Tag
      className={`meme ${onClick ? 'is-button' : ''} ${className}`}
      style={{ '--ratio': ratio, '--max-h': maxHeight }}
      onClick={onClick}
      type={onClick ? 'button' : undefined}
      aria-label={label}
    >
      {photo && <img src={imageUrl(photo.url)} alt="" draggable="false" />}
      {shown && (
        <span className={`meme-text ${sizeFor(caption)}`} lang={shown.lang}>
          {shown.text}
        </span>
      )}
    </Tag>
  );
}
