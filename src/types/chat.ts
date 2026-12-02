import type { ArtifactItem } from '@/types/artifact';

/**
 * 元宝侧栏的数据结构
 * 说明：当前为前端 mock，接入真实接口时保持这套结构即可，视图无需改动。
 */

/** 一段文本，可加粗、可标成人名 */
export interface TextRun {
  text: string;
  bold?: boolean;
  /** 参会人名：渲染成浅蓝底胶囊，人名可能出现在句中，不限于开头 */
  mention?: boolean;
  /** 行内可点击链接：蓝字，点击交给气泡的 onLinkClick */
  link?: boolean;
  /** 文字前的行内图标：meeting＝摄像头（会议），跟随文字颜色 */
  icon?: 'meeting';
}

/** 富文本块：段落 / 小标题 / 无序列表 */
export type RichBlock =
  | { type: 'paragraph'; runs: TextRun[] }
  | { type: 'heading'; text: string }
  | { type: 'list'; items: TextRun[][] };

/** 气泡里附带的图片（如截图记录里缩小的会议画面） */
export interface BubbleImage {
  src: string;
  alt: string;
  /** 显示宽度（px），高度按图片比例自动算 */
  width?: number;
  height?: number;
}

/**
 * 对话里的交互卡片（Figma 元宝Agent · Component Gallery 4:351）
 * - single：单选，选完提交；
 * - multi：多选，选完提交；
 * - confirm：只做确认，展示 summary 后按主按钮执行。
 */
export interface BubbleCard {
  /** 卡片类型标识，决定提交后元宝回什么 */
  id: 'summary-mode' | 'extract' | 'task-confirm';
  kind: 'single' | 'multi' | 'confirm';
  title: string;
  description: string;
  /** single / multi 的选项文案 */
  options?: string[];
  /** confirm 的摘要行 */
  summary?: { label: string; value: string }[];
  /** 主按钮文案 */
  primaryLabel: string;
  /** 次按钮文案（如「返回修改」） */
  secondaryLabel?: string;
}

/**
 * 默认折叠的补充信息（专业信息补充：术语 / 数据 / 竞品）
 * 折叠态只露一行标题 + 简述，避免打断开会；点击后展开 blocks。
 */
export interface BubbleFold {
  title: string;
  /** 折叠态下标题右侧的简述，如「术语 · 数据 · 竞品」 */
  hint?: string;
  blocks: RichBlock[];
}

/** 一个气泡 */
export interface Bubble {
  id: string;
  blocks: RichBlock[];
  /** 末尾是否带「查看原文」链接徽标 */
  withLink?: boolean;
  /** 附在文字下方的图片 */
  image?: BubbleImage;
  /** 附在文字下方的交互卡片 */
  card?: BubbleCard;
  /** 默认折叠的补充信息卡片；有 fold 的气泡 blocks 可以为空 */
  fold?: BubbleFold;
}

/** 会中子会话卡片上的内容预览条目 */
export interface SubSessionPreviewItem {
  role: 'user' | 'assistant';
  text: string;
}

/** 离开会议后同步到会外主会话的「会中子会话」快照 */
export interface MeetingSubSession {
  id: string;
  /** 会议主题 */
  topic: string;
  /** 会议时长 */
  duration: string;
  /** 参会人数 */
  memberCount: number;
  /** 会议对你而言如何结束：left＝你已离开这个会议，ended＝这个会议已结束 */
  endReason: 'left' | 'ended';
  /** 会议结束时间戳 */
  endedAt: number;
  /** 会议兜底摘要 */
  summary: string;
  /** 会中消息总数 */
  messageCount: number;
  /** 会中产物数量 */
  artifactCount: number;
  /** 会中识别的话题列表 */
  topics: string[];
  /** 卡片内展示的最新关键内容预览（最多 3 条） */
  previews: SubSessionPreviewItem[];
  /** 完整的会中消息流快照（点开卡片查看全部内容） */
  messages: ChatMessage[];
  /** 完整的会中产物快照 */
  artifacts: ArtifactItem[];
}

/** 元宝发出的一组消息（同一时间点的连续气泡） */
export interface AssistantMessage {
  id: string;
  role: 'assistant';
  /**
   * 毫秒时间戳
   * 渲染时不再每条都显示「元宝 + 时间」：连续消息间隔短时只标一次，
   * 所以时间必须是真实值，不能再用「刚刚」这种文案。
   */
  createdAt: number;
  bubbles: Bubble[];
  /** 回答依据，例如「引用 · 2分钟前 黄婷婷」 */
  source?: string;
  /** 这条回答生成的文件：在气泡下方显示可点击的产物卡片（Figma 811:30015） */
  artifact?: ArtifactItem;
  /** 多文件附件列表：与 artifact 共用 Figma 811:30015 文件卡片样式 */
  artifacts?: ArtifactItem[];
  /** 刚入会且开启云笔记：在气泡下方显示「元宝笔记」卡片（Figma 811:41211） */
  recordingCard?: boolean;
  /** 笔记卡主标题（会议主题，如「元宝笔记：产品方案评审」），不填用默认会议主题 */
  recordingTitle?: string;
  /** 笔记卡次级信息行（如 ['PDF', '128KB']，对齐 Figma 811:38610） */
  recordingMeta?: string[];
  /** 笔记卡副标题（会议摘要，超出单行省略），对齐 Figma 811:41233 */
  recordingSummary?: string;
  /** 离开会议后同步到会外的「会中子会话」卡片 */
  subSession?: MeetingSubSession;
  /** 离开会议后延迟生成的会后纪要预览卡 */
  postMeetingNoteCard?: boolean;
  /** 追问建议 */
  followUps?: string[];
  /** 元宝主动记下的笔记（实时纪要、阶段小结、截图记录）；回答用户提问的消息不算 */
  isNote?: boolean;
}

/** 用户提问 */
export interface UserMessage {
  id: string;
  role: 'user';
  text: string;
  createdAt: number;
  /** 用户附带的单个文件卡片（Figma 811:30015） */
  artifact?: ArtifactItem;
  /** 用户附带的多个文件卡片（Figma 811:30015） */
  artifacts?: ArtifactItem[];
}

export type ChatMessage = AssistantMessage | UserMessage;
