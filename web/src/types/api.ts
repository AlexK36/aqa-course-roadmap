export type Role = 'student' | 'mentor' | 'admin';

export type User = {
  id: number;
  username: string;
  displayName: string;
  role: Role;
};

export type ProgressTotals = {
  percent: number;
  earned: number;
  total: number;
};

export type TaskKind = 'question' | 'small' | 'big';

export type TaskStatus = {
  score: number;
  verdict: string | null;
  revealed: boolean;
  done: boolean;
};

export type RoadmapModule = {
  id: string;
  order: number;
  block: string;
  title: string;
  goal: string;
  gradeTarget: string;
  weekLabel: string;
  hours: number | null;
  contentReady: number;
  counts: { question: number; small: number; big: number };
  percent: number;
  tasks: TaskStatus[];
};

export type Roadmap = {
  user: User;
  overall: ProgressTotals;
  blocks: Array<{ block: string; percent: number }>;
  modules: RoadmapModule[];
};

export type QuestionOption = {
  index: number;
  text: string;
};

export type SourceFile = {
  name: string;
  content: string;
};

export type QuestionTask = {
  id: string;
  kind: 'question';
  title: string;
  weight: number;
  moduleId: string;
  prompt: string;
  options: QuestionOption[];
  multiple: boolean;
  status: TaskStatus;
};

export type PracticeTask = {
  id: string;
  kind: 'small' | 'big';
  title: string;
  weight: number;
  moduleId: string;
  prompt: string;
  statement: string;
  requirements: string[];
  files: SourceFile[];
  visibleTests: SourceFile[];
  runnable: boolean;
  qualityGate: { enabled: boolean; description: string } | null;
  hints: string[];
  status: TaskStatus;
};

export type PublicTask = QuestionTask | PracticeTask;

export type CourseModule = {
  id: string;
  order: number;
  block: string;
  title: string;
  goal: string;
  gradeTarget: string;
  weekLabel: string;
  hours: number | null;
  theory: string;
  contentReady: number;
  percent: number;
  tasks: PublicTask[];
};

export type AnswerResult = {
  score: number;
  verdict: string;
  correct: boolean;
  explanation: string;
  detail?: { correctIndexes?: number[] };
};

export type RunTest = {
  name: string;
  status: 'passed' | 'failed' | string;
  detail?: string;
};

export type RunFinding = {
  rule: string;
  file: string;
  message: string;
};

export type RunResult = {
  attemptId?: number;
  verdict: string;
  score: number;
  level: string;
  done: boolean;
  error: string | null;
  compilerOutput: string | null;
  summary: { found: number; successful: number; failed: number } | null;
  tests: RunTest[];
  findings: RunFinding[];
  qualityGate: { detected?: boolean } | null;
  timedOut?: boolean;
};

export type Solution = {
  kind: TaskKind;
  correct?: Array<{ index: number; text: string }>;
  files?: SourceFile[];
  explanation?: string;
};

export type AdminUser = {
  id: number;
  username: string;
  display_name: string;
  role: Role;
  last_login_at: string | null;
  percent: number;
  earned: number;
  total: number;
};

export type AdminContent = {
  modules: Array<{
    id: string;
    order: number;
    title: string;
    block: string;
    contentReady: number;
    counts: { question: number; small: number; big: number };
  }>;
  warnings: string[];
};

export type UserProgressTask = {
  id: string;
  title: string;
  score: number;
  done: boolean;
  revealed: boolean;
};

export type UserProgress = {
  user: { id: number; username: string; display_name: string; role: Role };
  progress: {
    overall: ProgressTotals;
    modules: Array<{
      id: string;
      order: number;
      title: string;
      tasks: UserProgressTask[];
    }>;
  };
  reveals: Array<{
    task_id: string;
    reason: string | null;
    created_at: string;
    actor: string | null;
  }>;
};
