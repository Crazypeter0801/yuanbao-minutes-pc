import { useEffect, useRef, useState, type FC } from 'react';
import { YuanbaoSidebar } from '@/components/YuanbaoSidebar';
import { FloatingWindow } from '@/components/sidebar/FloatingWindow';
import {
  buildArtifact,
  buildArtifactCreatedMessage,
  companionArtifacts,
  resolveArtifactTitle,
  type ArtifactKind,
} from '@/data/artifacts';
import { useYuanbaoChat } from '@/hooks/useYuanbaoChat';
import type { ArtifactItem } from '@/types/artifact';
import type { ChatMessage, MeetingSubSession } from '@/types/chat';

const CREATE_FILE_PATTERN = /创建|建个|生成|做一?份|出一份/;
const FILE_KIND_PATTERN = /pdf|ppt|幻灯片|文件|纪要文档/i;

interface SubSessionWindowProps {
  /** 会中子会话快照 */
  subSession: MeetingSubSession;
  /** 弹窗默认左上角坐标（相对舞台） */
  defaultOffset: { x: number; y: number };
  zIndex: number;
  onFocus: () => void;
  onClose: () => void;
  /** 子会话内继续提问或生成产物后，回写最新快照到上层并同步会外卡片 */
  onSync: (subSessionId: string, messages: ChatMessage[], artifacts: ArtifactItem[]) => void;
}

/**
 * 离开会议后点击「会中子会话」卡片弹出的独立子会话窗口：
 * 复用 FloatingWindow 浮窗与 YuanbaoSidebar 对话流，保留完整会中记录并支持继续提问与生成文件。
 */
export const SubSessionWindow: FC<SubSessionWindowProps> = ({
  subSession,
  defaultOffset,
  zIndex,
  onFocus,
  onClose,
  onSync,
}) => {
  const initialMessagesRef = useRef(subSession.messages);
  const chat = useYuanbaoChat(initialMessagesRef.current);
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>(() => subSession.artifacts);
  const [detailOpen, setDetailOpen] = useState(false);
  const lastSyncedRef = useRef({
    messages: initialMessagesRef.current,
    artifacts: subSession.artifacts,
  });

  useEffect(() => {
    if (
      chat.messages === lastSyncedRef.current.messages &&
      artifacts === lastSyncedRef.current.artifacts
    ) {
      return;
    }
    lastSyncedRef.current = { messages: chat.messages, artifacts };
    onSync(subSession.id, chat.messages, artifacts);
  }, [artifacts, chat.messages, onSync, subSession.id]);

  const handleSubmit = (text: string) => {
    if (CREATE_FILE_PATTERN.test(text) && FILE_KIND_PATTERN.test(text)) {
      const kind: ArtifactKind = /ppt|幻灯片/i.test(text) ? 'pptx' : 'pdf';
      const title = resolveArtifactTitle(text, kind);
      chat.runTask(text, () => {
        const created = buildArtifact(kind, title);
        setArtifacts((previous) =>
          previous.some((item) => item.id === companionArtifacts[0].id)
            ? [created, ...previous]
            : [created, ...companionArtifacts, ...previous],
        );
        chat.push(buildArtifactCreatedMessage(created));
      });
      return;
    }

    chat.ask(text);
  };

  return (
    <FloatingWindow
      id="yuanbao"
      title={subSession.topic}
      badge="子会话"
      badgeTone="blue"
      width={640}
      height={520}
      defaultOffset={defaultOffset}
      zIndex={zIndex}
      onFocus={onFocus}
      onClose={onClose}
    >
      <YuanbaoSidebar
        chat={chat}
        artifacts={artifacts}
        onClose={onClose}
        onSubmit={handleSubmit}
        noteTopics={subSession.topics}
        showHeader={false}
        showTopActivity={false}
        placeholder="在此子会话中继续提问"
        toastPlacement="top"
        detailOpen={detailOpen}
        onDetailOpenChange={setDetailOpen}
        hasActiveTasks={false}
      />
    </FloatingWindow>
  );
};
