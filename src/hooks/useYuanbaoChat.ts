import { useCallback, useEffect, useRef, useState } from 'react';
import { answerQuestion, buildStageSummary, createId, type ReplyTopic } from '@/data/yuanbaoContent';
import type { AssistantMessage, ChatMessage, MeetingSubSession } from '@/types/chat';

/** 模拟元宝思考耗时（ms）：3 秒完整呈现状态条动效与处理过程 */
const ANSWER_DELAY = 3000;

export interface YuanbaoChat {
  messages: ChatMessage[];
  /** 正在等待元宝回答（多条并发提问时，全部回答落地才结束） */
  isThinking: boolean;
  /** 提问：先追加用户消息，再异步追加回答 */
  ask: (question: string) => void;
  /** 追加一条元宝消息（如立即总结） */
  push: (message: AssistantMessage) => void;
  /**
   * 先出用户气泡，思考片刻后再执行 respond
   * 给「生成文件」这类不走问答规则、但仍要像一次正常对话的任务用
   */
  runTask: (question: string, respond: () => void) => void;
  /**
   * 无需新增用户气泡、但仍由用户操作（如卡片选项提交）触发的 3 秒思考后回复
   */
  replyAfterThinking: (respond: () => void) => void;
  /** 立即生成阶段小结 */
  summarizeNow: () => void;
  /** 更新消息流中对应会中子会话卡片的快照（如子会话弹窗内继续追问后同步计数与预览） */
  updateSubSession: (subSession: MeetingSubSession) => void;
  /** 重置会话为初始消息并清理未完成的定时器 */
  reset: () => void;
}

/**
 * 元宝对话状态
 * 三个方案都用它管理消息流：A 把纪要和问答放进同一个实例；
 * B 的两个 Tab 各用一个实例；C 只用一个问答实例。
 */
export function useYuanbaoChat(initial: ChatMessage[]): YuanbaoChat {
  const [messages, setMessages] = useState<ChatMessage[]>(initial);
  /** 待回答数量：用计数而非布尔，否则并发提问时第一条回答落地就提前结束思考态 */
  const [pending, setPending] = useState(0);
  /** 上一条回答的主题，供问答规则处理「语气再正式一点」这类依赖上下文的追问 */
  const lastTopic = useRef<ReplyTopic | undefined>(undefined);
  const initialRef = useRef(initial);
  const timers = useRef<number[]>([]);

  // 卸载时清理未完成的回答，避免对已卸载组件 setState
  useEffect(
    () => () => {
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current = [];
    },
    [],
  );

  const push = useCallback((message: AssistantMessage) => {
    setMessages((previous) =>
      previous.some((item) => item.id === message.id) ? previous : [...previous, message],
    );
  }, []);

  const ask = useCallback(
    (question: string) => {
      const text = question.trim();
      if (!text) {
        return;
      }
      // 回答在提问瞬间就定型（含上下文），避免连续提问时按落地顺序读取到别人的上下文
      const answer = answerQuestion(text, { lastTopic: lastTopic.current });
      lastTopic.current = answer.topic;

      setMessages((previous) => [...previous, { id: createId('q'), role: 'user', text, createdAt: Date.now() }]);
      setPending((count) => count + 1);
      const timer = window.setTimeout(() => {
        push({ ...answer.message, createdAt: Date.now() });
        setPending((count) => count - 1);
      }, ANSWER_DELAY);
      timers.current.push(timer);
    },
    [push],
  );

  const summarizeNow = useCallback(() => {
    push(buildStageSummary());
  }, [push]);

  const runTask = useCallback((question: string, respond: () => void) => {
    const text = question.trim();
    if (!text) {
      return;
    }
    setMessages((previous) => [...previous, { id: createId('q'), role: 'user', text, createdAt: Date.now() }]);
    setPending((count) => count + 1);
    const timer = window.setTimeout(() => {
      respond();
      setPending((count) => count - 1);
    }, ANSWER_DELAY);
    timers.current.push(timer);
  }, []);

  const replyAfterThinking = useCallback((respond: () => void) => {
    setPending((count) => count + 1);
    const timer = window.setTimeout(() => {
      respond();
      setPending((count) => count - 1);
    }, ANSWER_DELAY);
    timers.current.push(timer);
  }, []);

  const updateSubSession = useCallback((subSession: MeetingSubSession) => {
    setMessages((previous) =>
      previous.map((item) =>
        item.role === 'assistant' && item.subSession?.id === subSession.id
          ? { ...item, subSession }
          : item,
      ),
    );
  }, []);

  const reset = useCallback(() => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
    setPending(0);
    lastTopic.current = undefined;
    setMessages(initialRef.current);
  }, []);

  return {
    messages,
    isThinking: pending > 0,
    ask,
    push,
    runTask,
    replyAfterThinking,
    summarizeNow,
    updateSubSession,
    reset,
  };
}
