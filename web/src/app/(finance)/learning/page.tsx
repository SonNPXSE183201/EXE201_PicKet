import { notFound } from "next/navigation";
import { WebLessonPlayer } from "@/features/learning/lesson-player";
import { lessonPack, lessonSummaries, orderedLessons } from "@/features/learning/lesson-pack";
import { learningEnabled } from "@/features/learning/web-progress";
import "@/features/learning/learning.css";
import { Button, PageHeader } from "@/core/ui/kit";
import { LearningHomeView } from "./learning-home-view";
import "./learning.css";

export default async function LearningPage({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  if (!learningEnabled) notFound();
  const query = await searchParams;
  const lessons = orderedLessons();
  const order = lessons.map((lesson) => lesson.lessonId);
  const lesson = query.lesson ? lessons.find((row) => row.lessonId === query.lesson) : undefined;
  if (query.lesson && !lesson) notFound();

  if (lesson) {
    return (
      <div className="learning-route-page">
        <PageHeader eyebrow="Đang học" title="Học tài chính" subtitle={lesson.title} actions={<Button href="/learning" variant="secondary">Về lộ trình</Button>} />
        <div className="learning-player-shell">
          <WebLessonPlayer key={lesson.lessonId} lesson={lesson} order={order} />
        </div>
      </div>
    );
  }

  return (
    <div className="learning-page">
      <PageHeader eyebrow="Học tài chính" title="Học tài chính" subtitle="30 bài ngắn, học ngay trên trình duyệt." />
      <LearningHomeView lessons={lessonSummaries()} stages={lessonPack.stages} />
    </div>
  );
}
