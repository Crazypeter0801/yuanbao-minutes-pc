import type { FC } from 'react';
import iconNoteSvg from '@/assets/d2c/postMeeting1228/icon-note.svg';
import previewNoteImg from '@/assets/d2c/postMeeting1228/preview-note.png';
import { Pressable } from '@/components/common/Pressable';
import styles from './index.module.scss';

const NOTE_TITLE = '元宝笔记：产品评审会';

interface PostMeetingNoteCardProps {
  /** 点击整张卡片打开会后纪要 */
  onOpen?: () => void;
}

/** 会后生成完成的元宝笔记预览卡（Figma 1228:7699）。 */
export const PostMeetingNoteCard: FC<PostMeetingNoteCardProps> = ({ onOpen }) => (
  <Pressable
    className={styles.card}
    onClick={onOpen}
    ariaLabel={`打开${NOTE_TITLE}`}
  >
    <span className={styles.content}>
      <span className={styles.preview}>
        <span className={styles.previewDocument} aria-hidden="true">
          <img
            className={styles.previewImage}
            src={previewNoteImg}
            alt=""
            draggable={false}
          />
        </span>
      </span>
    </span>

    <span className={styles.attachment}>
      <span className={styles.iconBox} aria-hidden="true">
        <img
          className={styles.icon}
          src={iconNoteSvg}
          alt=""
          width={16}
          height={16}
          draggable={false}
        />
      </span>
      <span className={styles.title} title={NOTE_TITLE}>
        {NOTE_TITLE}
      </span>
    </span>
  </Pressable>
);
