import type { FC, ReactNode } from 'react';
import { Pressable } from '@/components/common/Pressable';
import type { RichBlock, TextRun } from '@/types/chat';
import styles from './index.module.scss';

interface RichTextProps {
  blocks: RichBlock[];
  /** 跟在最后一段末尾的行内元素（如链接徽标） */
  trailing?: ReactNode;
  /** 点击行内链接 */
  onLinkClick?: () => void;
}

const Runs: FC<{ runs: TextRun[]; onLinkClick?: () => void }> = ({ runs, onLinkClick }) => (
  <>
    {runs.map((run, index) => {
      const icon = run.icon === 'meeting' ? <span className={styles.meetingIcon} aria-hidden="true" /> : null;
      if (run.link) {
        return (
          <Pressable as="span" className={styles.link} key={index} onClick={onLinkClick}>
            {icon}
            {run.text}
          </Pressable>
        );
      }
      // 人名胶囊可以出现在句子任何位置，所以放在 run 级别而不是气泡头
      if (run.mention) {
        return (
          <span className={styles.mention} key={index}>
            {run.text}
          </span>
        );
      }
      if (run.bold) {
        return (
          <strong className={styles.bold} key={index}>
            {run.text}
          </strong>
        );
      }
      return <span key={index}>{run.text}</span>;
    })}
  </>
);

/**
 * 元宝消息富文本
 * 段落 / 小标题（600）/ 无序列表（圆点缩进 18，Figma 248:14751）；
 * 行内支持加粗与人名胶囊。
 */
export const RichText: FC<RichTextProps> = ({ blocks, trailing, onLinkClick }) => {
  const lastIndex = blocks.length - 1;
  const trailingInline = blocks[lastIndex]?.type === 'paragraph';

  return (
    <div className={styles.rich}>
      {blocks.map((block, index) => {
        const isLast = index === lastIndex;

        if (block.type === 'heading') {
          return (
            <p className={styles.heading} key={index}>
              {block.text}
            </p>
          );
        }

        if (block.type === 'list') {
          return (
            <ul className={styles.list} key={index}>
              {block.items.map((item, itemIndex) => (
                <li className={styles.item} key={itemIndex}>
                  <Runs runs={item} onLinkClick={onLinkClick} />
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p className={styles.paragraph} key={index}>
            <Runs runs={block.runs} onLinkClick={onLinkClick} />
            {isLast && trailingInline && trailing}
          </p>
        );
      })}
      {!trailingInline && trailing}
    </div>
  );
};
