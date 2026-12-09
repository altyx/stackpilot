/**
 * Turns an instance address into a fragment usable in a secure-store key,
 * which only accepts letters, digits, `.`, `-` and `_`.
 *
 * Every other character, `_` included, becomes an escape of fixed width:
 * `_` and two hex digits, or `_u` and six beyond Latin-1. Two different
 * addresses therefore never share a key, which a plain substitution by `_`
 * couldn't promise.
 */
export function instanceScope(baseUrl: string): string {
  return Array.from(baseUrl, (char) => {
    if (/[A-Za-z0-9.-]/.test(char)) return char;
    const code = char.codePointAt(0) ?? 0;
    return code < 0x100
      ? `_${code.toString(16).padStart(2, '0')}`
      : `_u${code.toString(16).padStart(6, '0')}`;
  }).join('');
}
