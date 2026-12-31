import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Task } from "@deliberate/shared";
import { Icon } from "./Icon";
import "./ExerciseSummary.css";

// A published description may cover several paragraphs. Keep the author's
// words and cut only at a sentence or word boundary, never inside a word.
function excerpt(text: string) {
  if (text.length <= 190) return text;
  const sentence = text.slice(0, 175).match(/^.{60,}?[.!?](?=\s)/su)?.[0];
  if (sentence) return sentence;
  const prefix = text.slice(0, 150).replace(/\s+\S*$/u, "");
  return prefix.length < 62 || !text[prefix.length]?.match(/\s/u)
    ? text
    : prefix.replace(/[,;:]$/u, "") + "…";
}

export function ExerciseSummary({
  task,
  withTags = false,
}: {
  task: Task;
  withTags?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const id = useId();
  const moreLabel = t(open ? "quoti.less" : "quoti.more");
  const text = task.description.trim();
  const preview = excerpt(text);
  const showAll = preview !== text || (withTags && task.tags.length > 2);
  const tags = open ? task.tags : task.tags.slice(0, 2);
  return (
    <div className="qt-summary">
      <div id={id}>
        {text && (
          <p className="qt-task-description" lang={task.language ?? undefined}>
            {open ? text : preview}
          </p>
        )}
        {withTags && (
          <div className="qt-task-tags">
            <span>
              {t("library.difficulty", { difficulty: task.base_difficulty })}
            </span>
            {tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        )}
      </div>
      {showAll && (
        <button
          type="button"
          className="qt-read-more"
          aria-controls={id}
          aria-expanded={open}
          aria-label={`${moreLabel} — ${task.title}`}
          onClick={() => setOpen(!open)}
        >
          {moreLabel}
          <Icon name="chevron" size={14} />
        </button>
      )}
    </div>
  );
}
