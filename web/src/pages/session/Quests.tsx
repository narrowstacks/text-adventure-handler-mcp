import type { Quest } from "../../../shared/types";
import { Icon } from "../../components/Icon";
import { Chip, EmptyState, Meter, Properties, SectionTitle } from "../../components/ui";

const GROUPS = [
  { status: "active", title: "In progress", tone: "info" as const },
  { status: "completed", title: "Completed", tone: "success" as const },
  { status: "failed", title: "Failed", tone: "danger" as const },
];

function QuestCard({ quest }: { quest: Quest }) {
  const done = new Set(quest.completed_objectives);
  const total = quest.objectives.length;
  const complete = quest.objectives.filter((o) => done.has(o)).length;
  const showDescription = quest.description && quest.description !== "New Quest";
  return (
    <li className={`card quest quest--${quest.status}`}>
      <header className="quest__head">
        <h3>{quest.title}</h3>
        {total > 0 && (
          <span className="quest__progress num">
            {complete} of {total}
          </span>
        )}
      </header>
      {showDescription && <p className="quest__desc">{quest.description}</p>}
      {total > 0 && (
        <>
          <Meter
            value={complete}
            max={total}
            label={`${quest.title} progress`}
            tone={quest.status === "failed" ? "danger" : "success"}
            size="sm"
          />
          <ul className="objectives">
            {quest.objectives.map((o) => (
              <li key={o} className={done.has(o) ? "is-done" : undefined}>
                <Icon name={done.has(o) ? "check" : "circle"} size={16} />
                <span>{o}</span>
                {done.has(o) && <span className="visually-hidden">(done)</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {Object.keys(quest.rewards).length > 0 && (
        <div className="quest__rewards">
          <span className="eyebrow">Rewards</span>
          <Properties data={quest.rewards} />
        </div>
      )}
    </li>
  );
}

export function Quests({ quests }: { quests: Quest[] }) {
  if (quests.length === 0) {
    return (
      <EmptyState icon="scroll" title="No quests yet">
        Quests appear when the narrator calls <code>update_quest</code>.
      </EmptyState>
    );
  }
  const known = new Set(GROUPS.map((g) => g.status));
  const groups = [
    ...GROUPS,
    ...[...new Set(quests.map((q) => q.status))].filter((s) => !known.has(s)).map((s) => ({ status: s, title: s, tone: "neutral" as const })),
  ];
  return (
    <div className="stack">
      {groups.map((g) => {
        const list = quests.filter((q) => q.status === g.status);
        if (list.length === 0) return null;
        return (
          <section key={g.status} aria-label={g.title}>
            <SectionTitle aside={<Chip tone={g.tone}>{list.length}</Chip>}>{g.title}</SectionTitle>
            <ul className="card-list">
              {list.map((q) => (
                <QuestCard key={q.id} quest={q} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
