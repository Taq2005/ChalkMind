export type MathKind = 'equation' | 'function' | 'expression'

export interface ConvertResult {
  latex: string
  plainExpression: string
  type: MathKind
}

export interface Step {
  latex: string
  text: string
}

export type AnswerKind = 'value' | 'solutions' | 'equivalent' | 'none'

export interface ExplainResult {
  steps: Step[]
  answerKind: AnswerKind
  answer: string[]
  variable: string
}

/** 'verified' = math.js agrees, 'mismatch' = math.js disagrees, 'unchecked' = could not be checked. */
export type Verification = 'verified' | 'mismatch' | 'unchecked'

export interface VerifiedExplain extends ExplainResult {
  verification: Verification
  /** Short human-readable note about the check (shown in the badge tooltip). */
  verificationNote: string
}
