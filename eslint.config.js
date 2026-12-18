import globals from 'globals';

export default [{ ignores: ['coverage/**'] }, {
  languageOptions: { globals: globals.node },
  rules: { 'no-undef': 'error', 'no-unused-vars': ['error', { argsIgnorePattern: '^_' }] },
}];
