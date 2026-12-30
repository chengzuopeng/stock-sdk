import { createHighlighterCore } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import typescript from 'shiki/langs/typescript.mjs'
import githubDark from 'shiki/themes/github-dark.mjs'

// The Playground generates TypeScript only. Reuse the grammar across edits.
const highlighter = createHighlighterCore({
  langs: [typescript],
  themes: [githubDark],
  engine: createJavaScriptRegexEngine(),
})

export async function highlight(code: string): Promise<string> {
  return (await highlighter).codeToHtml(code, { lang: 'typescript', theme: 'github-dark' })
}
