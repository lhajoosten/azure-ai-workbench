import parser from '@typescript-eslint/parser';
import hooks from 'eslint-plugin-react-hooks';
export default [{
  files:['src/**/*.tsx','src/**/*.ts'],
  languageOptions:{parser,parserOptions:{ecmaVersion:2022,sourceType:'module',ecmaFeatures:{jsx:true}}},
  plugins: {'react-hooks':hooks},
  rules:{'react-hooks/rules-of-hooks':'error','react-hooks/exhaustive-deps':'error'}
}];
