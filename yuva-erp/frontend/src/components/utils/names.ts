// Names, in every form of the app. Two kinds:
//   person: a student, a parent, a teacher, a principal, the Super Admin (and an author or a signature): letters of any language (with their
//           marks, like the signs of Hindi), spaces, and only a dot, an apostrophe and a hyphen (Md. Sahil, D'Souza, Mary-Ann). NO numbers.
//   title:  a coaching, a program, a batch, a city: the same, and numbers are fine too ("Class 10", "Batch A1").
//   people: the box for the mentors of a batch or a class period: names of persons, joined with a comma or &.
// Symbols (@ # $ % ^ & * ! ( ) ...) are in neither. A character that is not allowed is not written, and a red line says why. The server
// refuses them too.

export type NameKind = 'person' | 'title' | 'people';

const NOT_ALLOWED: Record<NameKind, RegExp> = {
  person: /[^\p{L}\p{M} .'’-]/gu,
  title: /[^\p{L}\p{M}0-9 .'’-]/gu,
  people: /[^\p{L}\p{M} .'’,&-]/gu
};

export const NAME_WARNING: Record<NameKind, string> = {
  person: 'Name not valid: numbers and symbols (like 1 2 3 @ # $ % & * ! ( )) cannot be used in a name.',
  title: 'Name not valid: symbols (like @ # $ % & * ! ( )) cannot be used in a name.',
  people: 'Name not valid: numbers and symbols (like 1 2 3 @ # $ % * ! ( )) cannot be used. Join several names with a comma or &.'
};

/** The text without the characters that this kind of name cannot have. */
export const cleanName = (value: string, kind: NameKind = 'person'): string => value.replace(NOT_ALLOWED[kind], '');

/** Is this a good name of this kind? (an empty box is not a bad name) */
export const isGoodName = (value: string, kind: NameKind = 'person'): boolean => cleanName(value, kind) === value;
