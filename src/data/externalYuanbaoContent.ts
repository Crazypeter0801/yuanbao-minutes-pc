import { createId } from '@/data/yuanbaoContent';
import type { ArtifactItem } from '@/types/artifact';
import type {
  AssistantMessage,
  ChatMessage,
  MeetingSubSession,
  RichBlock,
  SubSessionPreviewItem,
} from '@/types/chat';

/** 会外元宝独立窗口的初始欢迎消息（与会中自动纪要会话隔离，作为主 Session 示意） */
export function buildExternalWelcomeMessage(): AssistantMessage {
  return {
    id: 'external-yuanbao-welcome',
    role: 'assistant',
    createdAt: Date.now(),
    bubbles: [
      {
        id: 'external-yuanbao-welcome-bubble',
        blocks: [
          {
            type: 'paragraph',
            runs: [
              {
                text: '你好，这里是会外元宝窗口。你可以在这里随时提问、整理待办，或持续跟进各场会议的进展。',
              },
            ],
          },
        ],
      },
    ],
  };
}

function extractBlockText(block: RichBlock): string {
  if (block.type === 'paragraph') {
    return block.runs.map((run) => run.text).join('').trim();
  }
  if (block.type === 'heading') {
    return block.text.trim();
  }
  return block.items[0]?.map((run) => run.text).join('').trim() ?? '';
}

/** 从单条会中消息提取用于卡片预览的一行摘要 */
export function extractMessagePreview(message: ChatMessage): SubSessionPreviewItem | null {
  if (message.role === 'user') {
    const text =
      message.text.trim() || (message.artifact ? `发送文件「${message.artifact.name}」` : '');
    return text ? { role: 'user', text } : null;
  }

  for (const bubble of message.bubbles) {
    for (const block of bubble.blocks) {
      const text = extractBlockText(block);
      if (text) {
        return { role: 'assistant', text };
      }
    }
    if (bubble.fold?.title) {
      return { role: 'assistant', text: bubble.fold.title.trim() };
    }
    if (bubble.card?.title) {
      return { role: 'assistant', text: bubble.card.title.trim() };
    }
  }

  if (message.recordingTitle || message.recordingCard) {
    return {
      role: 'assistant',
      text: (message.recordingTitle ?? '已开启元宝笔记自动记录').trim(),
    };
  }

  if (message.artifact) {
    return { role: 'assistant', text: `生成文件：${message.artifact.name}` };
  }

  return null;
}

export interface BuildMeetingSubSessionParams {
  topic: string;
  duration: string;
  memberCount: number;
  /** 默认 left：目前只有「离开会议」入口 */
  endReason?: MeetingSubSession['endReason'];
  summary: string;
  messages: ChatMessage[];
  artifacts: ArtifactItem[];
  topics: string[];
}

/** 卡片外露最近一组问答：先「你」的提问，紧接其后元宝的回答；没有提问时返回空，卡片回退展示摘要 */
function buildLatestQaPreview(messages: ChatMessage[]): SubSessionPreviewItem[] {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role !== 'user') continue;
    const question = extractMessagePreview(messages[i]);
    if (!question) continue;
    for (let j = i + 1; j < messages.length; j += 1) {
      if (messages[j].role === 'user') break;
      const answer = extractMessagePreview(messages[j]);
      if (answer) return [question, answer];
    }
    return [question];
  }
  return [];
}

/** 将会中所有消息、产物与话题打包为「会中子会话」快照 */
export function buildMeetingSubSession(params: BuildMeetingSubSessionParams): MeetingSubSession {
  return {
    id: createId('sub-session'),
    topic: params.topic,
    duration: params.duration,
    memberCount: params.memberCount,
    endReason: params.endReason ?? 'left',
    endedAt: Date.now(),
    summary: params.summary,
    messageCount: params.messages.length,
    artifactCount: params.artifacts.length,
    topics: [...params.topics],
    previews: buildLatestQaPreview(params.messages),
    messages: [...params.messages],
    artifacts: [...params.artifacts],
  };
}

/** 构造离开会议后同步到会外主窗口的一条助手消息（携带会中子会话卡片） */
export function buildSyncedMeetingMessage(subSession: MeetingSubSession): AssistantMessage {
  return {
    id: createId('meeting-sync'),
    role: 'assistant',
    createdAt: subSession.endedAt,
    bubbles: [
      {
        id: createId('b'),
        blocks: [
          {
            type: 'paragraph',
            runs: [
              { text: '会议「' },
              { text: subSession.topic, bold: true },
              { text: '」已结束，已将会中子会话的全部内容同步到会外。' },
            ],
          },
        ],
      },
    ],
    subSession,
    followUps: ['总结刚才会议的待办', '帮我整理会后跟进邮件'],
  };
}

/** 构造会后纪要生成完成消息：先一句提示（摄像头图标 + 会议名蓝字可点），再出 Figma 1228:7699 文件预览卡。 */
export function buildPostMeetingNoteMessage(): AssistantMessage {
  return {
    id: createId('post-meeting-note'),
    role: 'assistant',
    createdAt: Date.now(),
    bubbles: [
      {
        id: createId('b'),
        blocks: [
          {
            type: 'paragraph',
            runs: [
              { text: '你的' },
              { text: '产品评审会', link: true, icon: 'meeting' },
              { text: '元宝笔记生成好了' },
            ],
          },
        ],
      },
    ],
    postMeetingNoteCard: true,
  };
}
