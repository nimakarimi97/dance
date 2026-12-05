import antfu from '@antfu/eslint-config'

export default antfu({
  vue: true,
  formatters: true,
  rules: {
    'style/brace-style': [
      'error',
      '1tbs',
      { allowSingleLine: true },
    ],
    'jsdoc/require-property-description': 'off',
    'test/no-import-node-test': 'off',
  },
})
