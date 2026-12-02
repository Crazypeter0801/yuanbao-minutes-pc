import { useMemo, useState, type FC } from 'react';
import { YuanbaoSidebar } from '@/components/YuanbaoSidebar';
import { FloatingWindow } from '@/components/sidebar/FloatingWindow';
import type { YuanbaoSession } from '@/hooks/useYuanbaoSession';
import type { MeetingSubSession } from '@/types/chat';

const noop = () => {};

interface SubSessionWindowProps {
  /** 会中子会话快照 */
  subSession: MeetingSubSession;
  /** 弹窗默认左上角坐标（相对舞台） */
  defaultOffset: { x: number; y: number };
  zIndex: number;
  onFocus: () => void;
  onClose: () => void;
}

/**
 * 离开会议后点击「会中子会话」卡片弹出的独立子会话窗口（只读查看）：
 * 复用 640×520 FloatingWindow 浮窗与 YuanbaoSidebar 对话流，仅展示完整会中记录与产物，不支持继续对话。
 */
export const SubSessionWindow: FC<SubSessionWindowProps> = ({
  subSession,
  defaultOffset,
  zIndex,
  onFocus,
  onClose,
}) => {
  const [detailOpen, setDetailOpen] = useState(false);

  const readOnlyChat = useMemo<YuanbaoSession>(
    () => ({
      messages: subSession.messages,
      isThinking: false,
      ask: noop,
      push: noop,
      runTask: noop,
      replyAfterThinking: noop,
      summarizeNow: noop,
      reset: noop,
    }),
    [subSession.messages],
  );

  return (
    <FloatingWindow
      id="yuanbao"
      title={subSession.topic}
      badge="会中对话"
      badgeTone="blue"
      width={640}
      height={520}
      defaultOffset={defaultOffset}
      zIndex={zIndex}
      onFocus={onFocus}
      onClose={onClose}
    >
      <YuanbaoSidebar
        chat={readOnlyChat}
        artifacts={subSession.artifacts}
        onClose={onClose}
        noteTopics={subSession.topics}
        showHeader={false}
        showTopActivity={false}
        readOnly
        toastPlacement="top"
        detailOpen={detailOpen}
        onDetailOpenChange={setDetailOpen}
        hasActiveTasks={false}
      />
    </FloatingWindow>
  );
};
