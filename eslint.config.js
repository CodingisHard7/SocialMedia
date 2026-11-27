import globals from 'globals';
import pluginJs from '@eslint/js';
import pluginReact from 'eslint-plugin-react';
import pluginReactHooks from 'eslint-plugin-react-hooks';

const files = ['src/**/*.{js,jsx}'];

export default [
  { ignores: ['dist', 'src/components/ui/**'] },
  { files, languageOptions: { globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } }, ...pluginJs.configs.recommended },
  {
    files,
    ...pluginReact.configs.flat.recommended,
    settings: { react: { version: 'detect' } },
    plugins: { react: pluginReact, 'react-hooks': pluginReactHooks },
    rules: {
      ...pluginReact.configs.flat.recommended.rules,
      'react/prop-types': 'off',
      'react/react-in-jsx-scope': 'off',
      'react/no-unescaped-entities': 'off',
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
];
