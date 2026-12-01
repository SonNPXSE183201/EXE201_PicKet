"use client";

import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { lessonPathStates, type BlockStage } from "@picket/domain";
import { Badge, EmptyState, IconTile, PaperCard, ProgressBar, SectionHeading } from "@/core/ui/kit";
import type { LessonSummary } from "@/features/learning/lesson-pack";
import { WEB_LEARNING_STORAGE_KEY, parseWebLearningProgress } from "@/features/learning/web-progress";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readRaw() {
  try { return window.localStorage.getItem(WEB_LEARNING_STORAGE_KEY); }
  catch { return null; }
}

const stateCopy = {
  done: { label: "Đã hoàn thành", tone: "success" as const, icon: "check", tile: "mint" as const },
  current: { label: "Đang học", tone: "warning" as const, icon: "book", tile: "peach" as const },
  locked: { label: "Chưa bắt đầu", tone: "neutral" as const, icon: "lock", tile: "blue" as const },
};

export function LearningHomeView({ lessons, stages }: { lessons: LessonSummary[]; stages: BlockStage[] }) {
  const raw = useSyncExternalStore(subscribe, readRaw, () => null);
  const knownIds = useMemo(() => new Set(lessons.map((lesson) => lesson.lessonId)), [lessons]);
  const completed = useMemo(() => new Set(parseWebLearningProgress(raw, knownIds)), [raw, knownIds]);
  const states = lessonPathStates(lessons.map((lesson) => lesson.lessonId), completed);
  const sortedStages = [...stages].sort((left, right) => left.order - right.order);
  const lessonById = new Map(lessons.map((lesson) => [lesson.lessonId, lesson]));
  const milestones = [
    { id: "first", title: "Bài học đầu tiên", done: completed.size >= 1 },
    { id: "three", title: "Ba bài học", done: completed.size >= 3 },
    { id: "all", title: "Hoàn thành lộ trình", done: lessons.length > 0 && completed.size >= lessons.length },
  ];

  return (
    <div className="lrn-home-view">
      <PaperCard className="lrn-progress-card">
        <IconTile icon="sparkle" tone="lilac" />
        <div className="lrn-progress-copy"><h2>Lộ trình của bạn</h2><p>{completed.size} trong {lessons.length} bài đã hoàn thành</p></div>
        <ProgressBar value={completed.size} max={Math.max(1, lessons.length)} label="Tiến độ lộ trình học" tone="lilac" />
        <Badge status="success">Lưu trên trình duyệt</Badge>
      </PaperCard>

      <section className="lrn-path-section" aria-label="Tiếp tục học">
        <div className="lrn-section-head"><div><p className="uk-eyebrow">Học từ thói quen</p><SectionHeading title="Tiếp tục học" /></div><p>Bài học ngắn giúp bạn hiểu rõ thói quen tiền bạc.</p></div>
        {!lessons.length ? <PaperCard><EmptyState icon="book" title="Chưa có bài học" description="Lộ trình học sẽ xuất hiện tại đây khi có nội dung mới." /></PaperCard> : null}
        {sortedStages.map((stage) => {
          const stageLessons = stage.lessonIds.flatMap((id) => {
            const lesson = lessonById.get(id);
            return lesson ? [lesson] : [];
          });
          if (!stageLessons.length) return null;
          return (
            <section className="lrn-stage" key={stage.stageId} aria-label={`Chặng ${stage.order}: ${stage.title}`}>
              <div className="lrn-stage-heading"><span>Chặng {stage.order}</span><h3>{stage.title}</h3></div>
              <PaperCard className="lrn-lesson-list">
                {stageLessons.map((lesson) => {
                  const state = states.get(lesson.lessonId) ?? "locked";
                  const visual = stateCopy[state];
                  const detail = `${lesson.minutes} phút · ${lesson.kind === "practice" ? "Thực hành" : "Cơ bản"}`;
                  const content = <><IconTile icon={visual.icon} tone={visual.tile} /><span className="lrn-lesson-copy"><strong>{lesson.title}</strong><small>{detail}</small></span><Badge status={visual.tone}>{visual.label}</Badge><span className="lrn-chevron" aria-hidden="true">›</span></>;
                  return state === "locked" ? (
                    <div className="lrn-lesson-row is-locked" key={lesson.lessonId}>{content}</div>
                  ) : (
                    <Link className={`lrn-lesson-row is-${state}`} key={lesson.lessonId} href={`/learning?lesson=${encodeURIComponent(lesson.lessonId)}`} aria-current={state === "current" ? "step" : undefined}>{content}</Link>
                  );
                })}
              </PaperCard>
            </section>
          );
        })}
      </section>

      <PaperCard className="lrn-milestone-card">
        <SectionHeading title="Dấu mốc học tập" />
        <div className="lrn-milestone-list">{milestones.map((milestone) => <div key={milestone.id}><IconTile icon={milestone.done ? "check" : "lock"} tone={milestone.done ? "mint" : "lilac"} /><span>{milestone.title}</span><Badge status={milestone.done ? "success" : "neutral"}>{milestone.done ? "Hoàn thành" : "Chưa mở"}</Badge></div>)}</div>
        <p>XP và dấu mốc chỉ ghi nhận học tập, không quy đổi thành tiền hay quyền lợi gói.</p>
      </PaperCard>
      <p className="lrn-disclaimer">Nội dung giáo dục tham khảo, không phải tư vấn tài chính cá nhân.</p>
    </div>
  );
}
