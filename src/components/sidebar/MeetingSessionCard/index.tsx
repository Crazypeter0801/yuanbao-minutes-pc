import type { FC } from 'react';
import iconChevron from '@/assets/d2c/icons/subSession1197/icon-chevron.svg';
import { Pressable } from '@/components/common/Pressable';
import { useSquircle } from '@/hooks/useSquircle';
import type { MeetingSubSession } from '@/types/chat';
import styles from './index.module.scss';

interface MeetingSessionCardProps {
  /** 离开会议后同步过来的会中子会话快照 */
  subSession: MeetingSubSession;
  /** 点击卡片弹出独立子会话窗口 */
  onOpen?: (subSession: MeetingSubSession) => void;
}

/**
 * 会外主会话中展示的「会中子会话」同步卡片（Figma 1197:85061 短卡片）：
 * 328 宽白底圆角 20 + 浅描边，含会议主题、状态胶囊、右箭头、会议名与时长，以及浅灰底最近一组问答预览。
 */
export const MeetingSessionCard: FC<MeetingSessionCardProps> = ({ subSession, onOpen }) => {
  const cardRef = useSquircle<HTMLSpanElement>(20, true);

  return (
    <Pressable
      className={styles.cardWrap}
      onClick={() => onOpen?.(subSession)}
      ariaLabel={`打开在「${subSession.topic}」中与元宝的聊天记录`}
    >
      <span ref={cardRef} className={styles.card}>
        <span className={styles.header}>
          <span className={styles.titleGroup}>
            <span className={styles.title}>与元宝的会中聊天</span>
          </span>
          <span className={styles.statusTag}>
            {subSession.endReason === 'ended' ? '这个会议已结束' : '已离开这个会议'}
          </span>
          <span className={styles.chevronWrap} aria-hidden="true">
            <span className={styles.chevronRotated}>
              <img src={iconChevron} alt="" width={16} height={16} draggable={false} />
            </span>
          </span>
        </span>

        <span className={styles.meta} title={`${subSession.topic} · ${subSession.duration}`}>
          {subSession.topic} · {subSession.duration}
        </span>

        <span className={styles.previewBox}>
          {subSession.previews.length > 0 ? (
            <span className={styles.previewList}>
              {subSession.previews.map((item, index) => {
                const isLast = index === subSession.previews.length - 1;
                const lineText = `${item.role === 'user' ? '你' : '元宝'}：${item.text}`;
                return (
                  <span
                    className={isLast ? styles.previewLineLast : styles.previewLine}
                    key={`${item.role}-${index}`}
                    title={lineText}
                  >
                    {lineText}
                  </span>
                );
              })}
            </span>
          ) : (
            <span className={styles.summaryText}>{subSession.summary}</span>
          )}
        </span>
      </span>
    </Pressable>
  );
};
