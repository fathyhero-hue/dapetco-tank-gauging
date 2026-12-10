import tseslint from 'typescript-eslint'

export default tseslint.config({ ignores: ['dist/**', 'references/**', 'private/**'] }, ...tseslint.configs.recommended)
