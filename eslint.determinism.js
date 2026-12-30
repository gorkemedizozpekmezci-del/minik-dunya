/**
 * What the simulation must not use, because the same world has to have the same result in every
 * browser and at every time. Math functions like `sin` may differ in their last digits.
 */
const EXACT_MATH = 'abs|imul|max|min|sign|trunc';

export const determinismRules = {
  'no-restricted-syntax': [
    'error',
    {
      selector: `MemberExpression[object.name='Math'][computed=false]:not([property.name=/^(${EXACT_MATH})$/])`,
      message: `Only these Math functions are the same in every browser: ${EXACT_MATH}.`,
    },
    {
      selector: "MemberExpression[object.name='Math'][computed=true]",
      message: 'Name the Math function, so that this rule can check it.',
    },
    {
      selector: "Identifier[name='Math']:not(MemberExpression > .object)",
      message: 'Math must not be passed on or taken apart, so that this rule can check it.',
    },
    {
      selector: "BinaryExpression[operator='**'], AssignmentExpression[operator='**=']",
      message: 'Powers may differ between browsers.',
    },
    {
      selector: 'CallExpression[callee.property.name=/^toLocale|^localeCompare$/]',
      message: 'The simulation must not depend on the language of the browser.',
    },
  ],
  'no-restricted-globals': [
    'error',
    ...['Date', 'performance', 'crypto', 'Intl', 'globalThis', 'window', 'self'].map((name) => ({
      name,
      message: 'The simulation only knows its world: no time, no chance, no browser.',
    })),
  ],
};
