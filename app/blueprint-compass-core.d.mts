export interface CompassRow {
  number: number;
  title: string;
  url: string;
  draft: boolean;
  headSha: string | null;
  labels: string[];
}
export interface CompassVerdict {
  status: string;
  priority: string;
  title: string;
  description: string;
  nextStep: string;
  qaPassed: false;
  productionAuthorized: false;
}
export function compassAssessment(input: {
  head?: string | null;
  pullRequests?: readonly CompassRow[];
  issues?: readonly CompassRow[];
}): CompassVerdict;
export function normalizeGitHubListing(rows: unknown, kind: "issue" | "pull", limit?: number, repository?: string | null): CompassRow[];
export function isAllowedRepository(value: unknown, registered: readonly string[]): boolean;
export function filterCompassProjects<T extends { name: string; repository: string; group: string }>(projects: readonly T[], query: string): T[];

export type CompassDirection = "ONE_ROUND" | "TWO_ROUNDS" | "FINISH_PRODUCT" | "ONE_STEP" | "ONE_PACKAGE" | "UNTIL_REQUIRED_GATE";
export const compassPolicySource: Readonly<{version:string;revision:string}>;
export const compassDirectionOptions: readonly Readonly<{id:CompassDirection;label:string;stop:string}>[];
export function compassPromptDraft(input: {repository:string;head:string|null;request:number;mode:CompassDirection;requirements:string;terminalResult:string}): Readonly<{key:string;text:string}> | null;

export type CompassPrompt = Readonly<{key:string;text:string}>;
export function compassReviewedPrompt(currentDraft: CompassPrompt | null, generated: CompassPrompt | null, editedText: string, reviewed: CompassPrompt | null): Readonly<{valid:boolean;review:CompassPrompt|null;approved:boolean}>;

export function compassReadbackIssue(status: number, data: unknown, repository: string, projectId: string): Readonly<{code:string;message:string}> | null;
