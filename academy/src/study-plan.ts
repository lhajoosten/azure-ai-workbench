/** The sequence is shared by the dashboard and planner; objective IDs stay stable. */
export const studyWeeks = [
  {
    title: 'Cloud Infrastructure',
    description: 'Build, deploy and troubleshoot an Azure container workload.',
    sessions: [
      {
        title: 'Build and identify images',
        objectives: ['C1', 'C2'],
        outcome: 'Explain how you can prove which image is running and build it in Azure.',
      },
      {
        title: 'Deploy to App Service',
        objectives: ['C3'],
        outcome:
          'Explain where a container gets its settings and secrets without rebuilding the image.',
      },
      {
        title: 'Operate Container Apps',
        objectives: ['C4', 'C5'],
        outcome:
          'Choose a revision and ingress strategy, then explain which signal should drive scaling.',
      },
      {
        title: 'Deploy to AKS',
        objectives: ['C6'],
        outcome: 'Explain how a deployment, its pods and a service work together.',
      },
      {
        title: 'Diagnose container failures',
        objectives: ['C7'],
        outcome:
          'Identify the first signal you would inspect and what result would disprove your hypothesis.',
      },
    ],
  },
  {
    title: 'AI Data & Retrieval',
    description: 'Choose, query and tune a data store for an AI application.',
    sessions: [
      {
        title: 'Design Cosmos DB access',
        objectives: ['D1', 'D2'],
        outcome: 'Justify a partition key and explain how you would measure the request-unit cost.',
      },
      {
        title: 'Retrieve and process Cosmos DB data',
        objectives: ['D3', 'D4'],
        outcome: 'Explain when to query a vector index and when to react to the change feed.',
      },
      {
        title: 'Design PostgreSQL data access',
        objectives: ['D5', 'D6', 'D10'],
        outcome: 'Explain how schema, indexes and pool sizing affect concurrent requests.',
      },
      {
        title: 'Tune PostgreSQL vector retrieval',
        objectives: ['D7', 'D8', 'D9'],
        outcome:
          'Propose a measurement that distinguishes a latency improvement from a loss of retrieval quality.',
      },
      {
        title: 'Cache and retrieve with Redis',
        objectives: ['D11', 'D12'],
        outcome: 'Explain when cached data can become stale and choose an invalidation strategy.',
      },
    ],
  },
  {
    title: 'Integration & Reliability',
    description: 'Connect services and reason about identity, delivery and failure.',
    sessions: [
      {
        title: 'Handle messages with Service Bus',
        objectives: ['I1', 'I2'],
        outcome:
          'Explain how your handler stays safe on redelivery and what belongs in the dead-letter queue.',
      },
      {
        title: 'Route events and invoke Functions',
        objectives: ['I3', 'I4'],
        outcome: 'Choose a delivery mechanism and explain how you would verify the trigger ran.',
      },
      {
        title: 'Use identity and protect secrets',
        objectives: ['S1', 'S2'],
        outcome:
          'Describe which principal needs access to which resource and how you would verify it.',
      },
      {
        title: 'Configure and observe services',
        objectives: ['S3', 'S4'],
        outcome: 'Show how you would follow one failed request across service boundaries.',
      },
      {
        title: 'Take a mock exam and review',
        objectives: [],
        outcome:
          'Identify the misconception that cost you the most and choose a different scenario to retest it.',
      },
    ],
  },
] as const;

export interface StudySelection {
  readonly week: number;
  readonly session: number;
}

export type LessonEvidence = Readonly<Partial<Record<string, boolean>>>;

/** Read counts report activity, not proficiency or completion of the hands-on task. */
export function countRead(objectives: readonly string[], evidence: LessonEvidence): number {
  return objectives.filter((id) => evidence[id]).length;
}

/** Prefer the first unread lesson session; leave the last review session available afterward. */
export function recommendedSession(evidence: LessonEvidence, fixedWeek?: number): StudySelection {
  if (fixedWeek !== undefined && !studyWeeks[fixedWeek]) return recommendedSession(evidence);
  for (const [week, plan] of studyWeeks.entries()) {
    if (fixedWeek !== undefined && week !== fixedWeek) continue;
    const session = plan.sessions.findIndex(
      ({ objectives }) => countRead(objectives, evidence) < objectives.length,
    );
    if (session !== -1) return { week, session };
  }
  const week = fixedWeek ?? studyWeeks.length - 1;
  return { week, session: (studyWeeks[week] ?? studyWeeks[0]).sessions.length - 1 };
}

/** Dashboard week links and individual session links use one-based URL segments. */
export function studySelection(route: string, evidence: LessonEvidence): StudySelection {
  const match = /^path\/([1-3])(?:\/([1-5]))?$/.exec(route);
  if (!match) return recommendedSession(evidence);
  const week = Number(match[1]) - 1;
  return match[2] ? { week, session: Number(match[2]) - 1 } : recommendedSession(evidence, week);
}

export function studyRoute({ week, session }: StudySelection): string {
  return 'path/' + (week + 1) + '/' + (session + 1);
}

/** Keep the original zero-based persisted keys, including imported v1 backups. */
export function reflectionKey({ week, session }: StudySelection): string {
  return week + '-' + session;
}

/** Plan in calendar days instead of local elapsed hours so DST cannot shift the date. */
export function sessionDate(start: string, { week, session }: StudySelection): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return undefined;
  const parsed = new Date(start + 'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== start)
    return undefined;
  parsed.setUTCDate(parsed.getUTCDate() + 7 * week + session);
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(parsed);
}
