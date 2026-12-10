import tseslint from 'typescript-eslint';
import hooks from 'eslint-plugin-react-hooks';
export default [
  { ignores: ['dist/**','test-results/**'] },
  ...tseslint.configs.recommended,
  { files: ['src/**/*.tsx'], plugins: { 'react-hooks': hooks }, rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' } }
];
