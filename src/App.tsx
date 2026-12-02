import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { WINDOW_TOAST_ROOT_ID } from "@/components/common/Toast";
import { DemoToolbar } from "@/components/demo/DemoToolbar";
import { MeetingTitleBar } from "@/components/meeting/MeetingTitleBar";
import { MeetingWindow } from "@/components/meeting/MeetingWindow";
import { PollComposer } from "@/components/poll/PollComposer";
import { ChatSidebar } from "@/components/sidebar/ChatSidebar";
import { FloatingWindow } from "@/components/sidebar/FloatingWindow";
import { MembersSidebar } from "@/components/sidebar/MembersSidebar";
import { SideDock, type SideAppId } from "@/components/sidebar/SideDock";
import { SIDE_APP_ORDER } from "@/components/sidebar/SideDock/apps";
import { SubSessionWindow } from "@/components/sidebar/SubSessionWindow";
import { YuanbaoSidebar } from "@/components/YuanbaoSidebar";
import { AGENT_TASKS, getRunningTaskStatus } from "@/data/agentTasks";
import {
  buildArtifact,
  buildArtifactCreatedMessage,
  buildArtifactSharedMessage,
  buildScreenshotArtifact,
  companionArtifacts,
  noteArtifact,
  resolveArtifactTitle,
  type ArtifactKind,
} from "@/data/artifacts";
import { buildAutoNote } from "@/data/autoNotes";
import type { CommandItem } from "@/data/commands";
import {
  buildMeetingSubSession,
  buildSyncedMeetingMessage,
  updateMeetingSubSession,
} from "@/data/externalYuanbaoContent";
import { meetingSession, SHARE_TO_GROUP_LABEL } from "@/data/meetingSession";
import { topicAt } from "@/data/meetingTopics";
import { buildPollPostedMessage, teamBuildingPoll } from "@/data/polls";
import { matchScenario } from "@/data/proactiveScenarios";
import { buildScreenshotNote, meetingShotSrc } from "@/data/yuanbaoContent";
import { useExternalYuanbaoSession } from "@/hooks/useExternalYuanbaoSession";
import { useMeetingChat } from "@/hooks/useMeetingChat";
import { useYuanbaoSession } from "@/hooks/useYuanbaoSession";
import type { ArtifactItem } from "@/types/artifact";
import type { ChatMessage, MeetingSubSession } from "@/types/chat";
import styles from "./App.module.scss";

/** 侧栏停靠状态 + 弹出独立浮窗列表；active 为 null 表示侧栏区为空、主窗口向左收缩 */
interface DockState {
  apps: SideAppId[];
  active: SideAppId | null;
  floating: SideAppId[];
}

/**
 * 从停靠区移除一个页签后的激活切换规则：
 * - 若关闭/弹出的是成员或聊天且元宝仍在侧栏里，自动切回元宝页签；
 * - 否则按固定顺序切到相邻残留页签；
 * - 若停靠区已空，置 active 为 null，触发主窗口向左收缩（保留 apps 供收起过渡动画结束再清空）。
 */
function removeFromDock(state: DockState, app: SideAppId): Pick<DockState, "apps" | "active"> {
  const ordered = SIDE_APP_ORDER.filter((id) => state.apps.includes(id));
  const rest = state.apps.filter((id) => id !== app);

  if (state.active !== app) {
    return { apps: rest, active: state.active };
  }

  if (rest.length === 0) {
    return { apps: state.apps, active: null };
  }

  if (app !== "yuanbao" && rest.includes("yuanbao")) {
    return { apps: rest, active: "yuanbao" };
  }

  const index = ordered.indexOf(app);
  const nextActive = ordered[index + 1] ?? ordered[index - 1] ?? rest[0];
  return { apps: rest, active: nextActive };
}

/**
 * 底栏按钮切换应用：
 * - 若该应用当前正浮出为独立窗口，重新吸附回侧栏并激活（主窗口向右展开）；
 * - 若该应用正是当前停靠激活页签，则关闭它；
 * - 否则在侧栏中打开/切到该页签（若侧栏收起，主窗口向右展开）。
 */
function toggleDockApp(state: DockState, app: SideAppId): DockState {
  if (state.floating.includes(app)) {
    const nextFloating = state.floating.filter((id) => id !== app);
    const baseApps = state.active === null ? [] : state.apps;
    const nextApps = baseApps.includes(app) ? baseApps : [...baseApps, app];
    return { apps: nextApps, active: app, floating: nextFloating };
  }

  if (state.active === app) {
    return { ...state, ...removeFromDock(state, app) };
  }

  if (state.active === null) {
    return { ...state, apps: [app], active: app };
  }

  return {
    ...state,
    apps: state.apps.includes(app) ? state.apps : [...state.apps, app],
    active: app,
  };
}

/** 打开并激活指定应用（如「聊天 >」或演示指令）：若已浮出则吸附回侧栏 */
function openDockApp(state: DockState, app: SideAppId): DockState {
  if (state.active === app && !state.floating.includes(app)) {
    return state;
  }
  const nextFloating = state.floating.filter((id) => id !== app);
  const baseApps = state.active === null ? [] : state.apps;
  const nextApps = baseApps.includes(app) ? baseApps : [...baseApps, app];
  return { apps: nextApps, active: app, floating: nextFloating };
}

/** 「建一个 PDF / PPT / 文件」这类说法都算要生成产物 */
const CREATE_FILE_PATTERN = /创建|建个|生成|做一?份|出一份/;
const FILE_KIND_PATTERN = /pdf|ppt|幻灯片|文件|纪要文档/i;
const EXTERNAL_YUANBAO_KEY = "external-yuanbao";

export default function App() {
  const [dock, setDock] = useState<DockState>({
    apps: ["yuanbao", "chat", "members"],
    active: "yuanbao",
    floating: [],
  });
  /** 演示态进行中任务开关：默认关闭（顶部展示空闲态），由右侧演示栏一键切换 */
  const [hasSimulatedTask, setHasSimulatedTask] = useState(false);
  /** 模拟任务开启时的执行阶段序号：每 3 秒推进一次，停靠侧栏与独立浮窗共用保持完全同步 */
  const [taskStageIndex, setTaskStageIndex] = useState(0);

  useEffect(() => {
    if (!hasSimulatedTask) {
      setTaskStageIndex(0);
      return undefined;
    }
    const timer = window.setInterval(() => {
      setTaskStageIndex((current) => current + 1);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [hasSimulatedTask]);

  const currentTaskStatus = getRunningTaskStatus(AGENT_TASKS, taskStageIndex);
  const [yuanbaoDetailOpen, setYuanbaoDetailOpen] = useState(false);
  /** 主窗口相对初始居中位置的自由拖拽偏移（px） */
  const [windowPos, setWindowPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [windowDragging, setWindowDragging] = useState(false);
  const stageElRef = useRef<HTMLDivElement>(null);
  const windowElRef = useRef<HTMLDivElement>(null);
  const windowDragRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
  } | null>(null);

  const handleWindowDragDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) {
      return;
    }
    const target = event.target as HTMLElement;
    if (target.closest('[data-nodrag], button, [role="button"], input, textarea')) {
      return;
    }
    const winEl = windowElRef.current;
    if (!winEl) {
      return;
    }
    const rect = winEl.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    windowDragRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      startX: windowPos.x,
      startY: windowPos.y,
      /* 顶部至少留 12px，保证标题栏绝不被拖出视口上方；左右与底部保证标题栏始终可拖回 */
      minY: windowPos.y - (rect.top - 12),
      maxY: windowPos.y + (window.innerHeight - 64 - rect.top),
      minX: windowPos.x - (rect.right - 200),
      maxX: windowPos.x + (window.innerWidth - 200 - rect.left),
    };
    setWindowDragging(true);
  }, [windowPos.x, windowPos.y]);

  const handleWindowDragMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const start = windowDragRef.current;
    if (!start) {
      return;
    }
    const rawX = start.startX + (event.clientX - start.pointerX);
    const rawY = start.startY + (event.clientY - start.pointerY);
    setWindowPos({
      x: Math.round(Math.min(start.maxX, Math.max(start.minX, rawX))),
      y: Math.round(Math.min(start.maxY, Math.max(start.minY, rawY))),
    });
  }, []);

  const handleWindowDragUp = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (!windowDragRef.current) {
      return;
    }
    windowDragRef.current = null;
    setWindowDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, []);
  const meetingChat = useMeetingChat();
  /** 从弹幕浮层「聊天 >」进来时，把焦点放进聊天输入框 */
  const [chatFocusSignal, setChatFocusSignal] = useState(0);

  /** 会外元宝独立窗口状态与独立会话（作为主 Session 示意，与会中侧栏隔离） */
  const externalChat = useExternalYuanbaoSession();
  const [externalArtifacts, setExternalArtifacts] = useState<ArtifactItem[]>([]);
  const [externalYuanbaoOpen, setExternalYuanbaoOpen] = useState(true);
  const [externalDetailOpen, setExternalDetailOpen] = useState(false);
  const [meetingStatus, setMeetingStatus] = useState<"in-meeting" | "ended">("in-meeting");
  const [subSessions, setSubSessions] = useState<Record<string, MeetingSubSession>>({});
  const subSessionsRef = useRef<Record<string, MeetingSubSession>>({});
  subSessionsRef.current = subSessions;
  const [openSubSessionIds, setOpenSubSessionIds] = useState<string[]>([]);
  const syncTimerRef = useRef<number | null>(null);
  const [floatingZOrder, setFloatingZOrder] = useState<string[]>([EXTERNAL_YUANBAO_KEY]);

  useEffect(
    () => () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    },
    [],
  );
  const [externalDefaultOffset, setExternalDefaultOffset] = useState<{ x: number; y: number }>({
    x: 16,
    y: 20,
  });

  const focusWindowKey = useCallback(
    (key: string) =>
      setFloatingZOrder((order) => [...order.filter((item) => item !== key), key]),
    [],
  );

  const getWindowZIndex = (key: string) => {
    const idx = floatingZOrder.indexOf(key);
    return 40 + (idx === -1 ? 0 : idx);
  };

  const toggleExternalYuanbao = useCallback(() => {
    setExternalYuanbaoOpen((open) => {
      const next = !open;
      if (next) {
        focusWindowKey(EXTERNAL_YUANBAO_KEY);
      }
      return next;
    });
  }, [focusWindowKey]);

  useLayoutEffect(() => {
    const updateExternalOffset = () => {
      const FLOATING_W = 376;
      const FLOATING_H = 766;
      const SAFE_MARGIN = 16;
      const idealX = windowPos.x - FLOATING_W - 24;
      const idealY = windowPos.y + 20;

      const stageRect = stageElRef.current?.getBoundingClientRect();
      if (!stageRect || typeof window === "undefined") {
        setExternalDefaultOffset({ x: idealX, y: idealY });
        return;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rightReserve = vw >= 1560 ? 148 : 20;
      const minStageX = SAFE_MARGIN - stageRect.left;
      const maxStageX = vw - rightReserve - FLOATING_W - stageRect.left;
      const minStageY = SAFE_MARGIN - stageRect.top;
      const maxStageY = Math.max(minStageY, vh - SAFE_MARGIN - FLOATING_H - stageRect.top);

      setExternalDefaultOffset({
        x: Math.round(Math.min(maxStageX, Math.max(minStageX, idealX))),
        y: Math.round(Math.min(maxStageY, Math.max(minStageY, idealY))),
      });
    };

    updateExternalOffset();
    window.addEventListener("resize", updateExternalOffset);
    return () => window.removeEventListener("resize", updateExternalOffset);
  }, [windowPos.x, windowPos.y]);

  const toggleApp = useCallback((app: SideAppId) => setDock((state) => toggleDockApp(state, app)), []);
  const openApp = useCallback((app: SideAppId) => setDock((state) => openDockApp(state, app)), []);
  const closeApp = useCallback(
    (app: SideAppId) => setDock((state) => ({ ...state, ...removeFromDock(state, app) })),
    [],
  );
  const popOutApp = useCallback(
    (app: SideAppId) => {
      focusWindowKey(app);
      setDock((state) => {
        const nextDock = removeFromDock(state, app);
        const nextFloating = [...state.floating.filter((id) => id !== app), app];
        return { ...nextDock, floating: nextFloating };
      });
    },
    [focusWindowKey],
  );
  const dockBackApp = useCallback((app: SideAppId) => setDock((state) => openDockApp(state, app)), []);
  const closeFloatingApp = useCallback(
    (app: SideAppId) => setDock((state) => ({ ...state, floating: state.floating.filter((id) => id !== app) })),
    [],
  );
  const focusFloatingApp = useCallback(
    (app: SideAppId) => {
      focusWindowKey(app);
      setDock((state) =>
        state.floating[state.floating.length - 1] === app
          ? state
          : { ...state, floating: [...state.floating.filter((id) => id !== app), app] },
      );
    },
    [focusWindowKey],
  );
  const closeAll = useCallback(() => setDock((state) => ({ ...state, active: null })), []);
  const handleDockClosed = useCallback(
    () => setDock((state) => (state.active === null ? { ...state, apps: [], active: null } : state)),
    [],
  );

  const [pollOpen, setPollOpen] = useState(false);
  /** 会中文件：一开始只有「元宝笔记」（来源），生成文件、记录画面后再往里加 */
  const [artifacts, setArtifacts] = useState<ArtifactItem[]>([noteArtifact]);
  const chat = useYuanbaoSession();
  const noteIndex = useRef(0);
  const lastArtifact = useRef<ArtifactItem | null>(null);
  const [topicCount, setTopicCount] = useState(0);
  const noteTopics = Array.from({ length: topicCount }, (_, index) => topicAt(index));

  /** 离开会议：将会中子会话的所有内容打包为一张同步卡片，推入会外元宝主窗口 */
  const handleLeaveMeeting = useCallback(() => {
    if (meetingStatus === "ended") {
      return;
    }
    const subSession = buildMeetingSubSession({
      topic: meetingSession.topic,
      duration: meetingSession.duration,
      memberCount: meetingSession.groupMembers,
      summary: meetingSession.summary,
      messages: chat.messages,
      artifacts,
      topics: noteTopics,
    });
    const syncedMessage = buildSyncedMeetingMessage(subSession);

    setSubSessions((previous) => ({ ...previous, [subSession.id]: subSession }));
    setMeetingStatus("ended");
    setDock((state) => ({ ...state, floating: [] }));
    setPollOpen(false);
    setHasSimulatedTask(false);
    setExternalArtifacts((previous) => {
      const existingIds = new Set(previous.map((item) => item.id));
      const added = artifacts.filter((item) => !existingIds.has(item.id));
      return [...added, ...previous];
    });
    setExternalYuanbaoOpen(true);
    focusWindowKey(EXTERNAL_YUANBAO_KEY);

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      externalChat.push(syncedMessage);
      syncTimerRef.current = null;
    }, 350);
  }, [artifacts, chat.messages, externalChat, focusWindowKey, meetingStatus, noteTopics]);

  /** 重新入会：重置会中子会话，便于再次演示离开同步流程 */
  const handleRejoinMeeting = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    chat.reset();
    setArtifacts([noteArtifact]);
    setTopicCount(0);
    noteIndex.current = 0;
    lastArtifact.current = null;
    setYuanbaoDetailOpen(false);
    setDock({
      apps: ["yuanbao", "chat", "members"],
      active: "yuanbao",
      floating: [],
    });
    setMeetingStatus("in-meeting");
  }, [chat]);

  /** 点击会外同步卡片：弹出独立子会话窗口（再次打开保留上次追问记录） */
  const handleOpenSubSession = useCallback(
    (subSession: MeetingSubSession) => {
      setSubSessions((previous) =>
        previous[subSession.id] ? previous : { ...previous, [subSession.id]: subSession },
      );
      setOpenSubSessionIds((ids) => (ids.includes(subSession.id) ? ids : [...ids, subSession.id]));
      focusWindowKey(subSession.id);
    },
    [focusWindowKey],
  );

  const handleCloseSubSession = useCallback(
    (id: string) => setOpenSubSessionIds((ids) => ids.filter((item) => item !== id)),
    [],
  );

  /** 子会话弹窗内继续提问或产出文件后，回写快照并同步会外卡片计数/预览 */
  const handleSyncSubSession = useCallback(
    (id: string, messages: ChatMessage[], nextArtifacts: ArtifactItem[]) => {
      const current = subSessionsRef.current[id];
      if (!current) {
        return;
      }
      const updated = updateMeetingSubSession(current, messages, nextArtifacts);
      subSessionsRef.current = { ...subSessionsRef.current, [id]: updated };
      setSubSessions((previous) => ({ ...previous, [id]: updated }));
      externalChat.updateSubSession(updated);
      setExternalArtifacts((previous) => {
        const existingIds = new Set(previous.map((item) => item.id));
        const added = nextArtifacts.filter((item) => !existingIds.has(item.id));
        return added.length > 0 ? [...added, ...previous] : previous;
      });
    },
    [externalChat],
  );

  /** 计算子会话弹窗默认位置：紧邻会外主窗口右侧居中展开（640×520），并按视口边界夹紧 */
  const computeSubSessionDefaultOffset = (index: number) => {
    const SUB_SESSION_W = 640;
    const SUB_SESSION_H = 520;
    const SAFE_MARGIN = 16;
    const idealX = externalDefaultOffset.x + 376 + 24 + index * 24;
    const idealY = externalDefaultOffset.y + Math.round((766 - SUB_SESSION_H) / 2) + index * 20;

    const stageRect = stageElRef.current?.getBoundingClientRect();
    if (!stageRect || typeof window === "undefined") {
      return { x: idealX, y: idealY };
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rightReserve = vw >= 1560 ? 148 : 20;
    const minStageX = SAFE_MARGIN - stageRect.left;
    const maxStageX = vw - rightReserve - SUB_SESSION_W - stageRect.left;
    const minStageY = SAFE_MARGIN - stageRect.top;
    const maxStageY = Math.max(minStageY, vh - SAFE_MARGIN - SUB_SESSION_H - stageRect.top);

    return {
      x: Math.round(Math.min(maxStageX, Math.max(minStageX, idealX))),
      y: Math.round(Math.min(maxStageY, Math.max(minStageY, idealY))),
    };
  };

  const createArtifact = (kind: ArtifactKind, title: string) => {
    const created = buildArtifact(kind, title);
    setArtifacts((previous) =>
      previous.some((item) => item.id === companionArtifacts[0].id)
        ? [created, ...previous]
        : [created, ...companionArtifacts, ...previous],
    );
    lastArtifact.current = created;
    chat.push(buildArtifactCreatedMessage(created));
  };

  const handleSubmit = (text: string, options?: { fromUser?: boolean }) => {
    const shared = lastArtifact.current;
    if (text === SHARE_TO_GROUP_LABEL && shared) {
      chat.runTask(text, () => chat.push(buildArtifactSharedMessage(shared)));
      return;
    }

    if (CREATE_FILE_PATTERN.test(text) && FILE_KIND_PATTERN.test(text)) {
      const kind: ArtifactKind = /ppt|幻灯片/i.test(text) ? "pptx" : "pdf";
      chat.runTask(text, () => createArtifact(kind, resolveArtifactTitle(text, kind)));
      return;
    }

    const scenario = matchScenario(text);
    if (!scenario) {
      chat.ask(text);
      return;
    }
    if (scenario.kind === "ask") {
      chat.ask(scenario.userText);
      if (scenario.opens === "poll") {
        setPollOpen(true);
      }
      return;
    }
    if (scenario.asReply || options?.fromUser) {
      chat.runTask(text, () => [scenario.build()].flat().forEach(chat.push));
      return;
    }
    [scenario.build()].flat().forEach(chat.push);
  };

  const runCommand = (item: CommandItem) => {
    openApp("yuanbao");
    if (item.effect === "auto-note") {
      chat.push(buildAutoNote(noteIndex.current));
      noteIndex.current += 1;
      return;
    }
    if (item.effect === "next-topic") {
      setTopicCount((current) => current + 1);
      return;
    }
    if (item.effect === "screenshot") {
      const note = buildScreenshotNote();
      chat.push(note);
      setArtifacts((previous) => [buildScreenshotArtifact(meetingShotSrc, note.createdAt), ...previous]);
      return;
    }
    handleSubmit(item.prompt ?? item.label);
  };

  const renderAppContent = (id: SideAppId, showHeader: boolean, inFloating: boolean) => {
    if (id === "chat") {
      return (
        <ChatSidebar
          chat={meetingChat}
          showHeader={showHeader}
          onClose={() => (inFloating ? closeFloatingApp("chat") : closeApp("chat"))}
          onPopOut={inFloating ? undefined : () => popOutApp("chat")}
          focusSignal={chatFocusSignal}
        />
      );
    }
    if (id === "members") {
      return (
        <MembersSidebar
          showHeader={showHeader}
          onClose={() => (inFloating ? closeFloatingApp("members") : closeApp("members"))}
          onPopOut={inFloating ? undefined : () => popOutApp("members")}
        />
      );
    }
    return (
      <YuanbaoSidebar
        chat={chat}
        artifacts={artifacts}
        onClose={() => (inFloating ? closeFloatingApp("yuanbao") : closeApp("yuanbao"))}
        onPopOut={inFloating ? undefined : () => popOutApp("yuanbao")}
        onSubmit={handleSubmit}
        noteTopics={noteTopics}
        showHeader={showHeader}
        detailOpen={yuanbaoDetailOpen}
        onDetailOpenChange={setYuanbaoDetailOpen}
        hasActiveTasks={hasSimulatedTask}
        taskStatusText={currentTaskStatus}
      />
    );
  };

  const dockOpen = dock.active !== null;
  const openApps: SideAppId[] = Array.from(new Set([...(dockOpen ? dock.apps : []), ...dock.floating]));

  /**
   * 计算弹出独立浮窗的初始位置（相对舞台左上角）：
   * 明显向右上角拉开分离感，并按当前视口尺寸做安全边界夹紧，避免出屏或与右侧演示控制台硬重叠。
   */
  const computeFloatingDefaultOffset = (index: number) => {
    const FLOATING_W = 376;
    const FLOATING_H = 766;
    const SAFE_MARGIN = 16;
    const idealX = windowPos.x + (dockOpen ? 1096 : 1044) + index * 24;
    const idealY = windowPos.y - 36 + index * 24;

    const stageRect = stageElRef.current?.getBoundingClientRect();
    if (!stageRect || typeof window === "undefined") {
      return { x: idealX, y: idealY };
    }

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // 宽屏下为最右侧吸附的演示控制台（宽约 134px）预留避让呼吸空间
    const rightReserve = vw >= 1560 ? 148 : 20;
    const minStageX = SAFE_MARGIN - stageRect.left;
    const maxStageX = vw - rightReserve - FLOATING_W - stageRect.left;
    const minStageY = SAFE_MARGIN - stageRect.top;
    const maxStageY = Math.max(minStageY, vh - SAFE_MARGIN - FLOATING_H - stageRect.top);

    return {
      x: Math.round(Math.min(maxStageX, Math.max(minStageX, idealX))),
      y: Math.round(Math.min(maxStageY, Math.max(minStageY, idealY))),
    };
  };

  return (
    <div className={styles.page}>
      <div className={styles.frame}>
        {/* 固定 1397×806 舞台锚点（Figma 811:24867）：主窗口靠左停放，侧栏全部关闭或浮出时向左收缩到 1019，左侧会中区原地不动 */}
        <div ref={stageElRef} className={styles.windowStage}>
          {meetingStatus === "in-meeting" && (
            <>
              <div
                ref={windowElRef}
                className={`${styles.window} ${windowDragging ? styles.windowDragging : ""}`}
                id={WINDOW_TOAST_ROOT_ID}
                style={{ transform: `translate3d(${windowPos.x}px, ${windowPos.y}px, 0)` }}
              >
                {/* 顶部状态栏（Figma 811:24870 win状态栏）：横跨会议区与侧栏上方 */}
                <MeetingTitleBar
                  dragHandlers={{
                    dragging: windowDragging,
                    onPointerDown: handleWindowDragDown,
                    onPointerMove: handleWindowDragMove,
                    onPointerUp: handleWindowDragUp,
                  }}
                />
                <div className={styles.workspaceRow}>
                  <div className={styles.meetingArea}>
                    <MeetingWindow
                      activeApp={dock.active}
                      openApps={openApps}
                      onToggleApp={toggleApp}
                      barrage={meetingChat.barrage}
                      onSendBarrage={meetingChat.send}
                      onOpenChat={() => {
                        openApp("chat");
                        setChatFocusSignal((value) => value + 1);
                      }}
                      onLeaveMeeting={handleLeaveMeeting}
                    />
                    {pollOpen && (
                      <PollComposer
                        draft={teamBuildingPoll}
                        onClose={() => setPollOpen(false)}
                        onSubmit={() => {
                          setPollOpen(false);
                          chat.push(buildPollPostedMessage(teamBuildingPoll.title));
                        }}
                      />
                    )}
                  </div>
                  <SideDock
                    apps={dock.apps}
                    active={dock.active}
                    onSelect={openApp}
                    onCloseApp={closeApp}
                    onPopOutApp={popOutApp}
                    onCloseAll={closeAll}
                    onToggleYuanbaoDetail={() => setYuanbaoDetailOpen((open) => !open)}
                    onClosed={handleDockClosed}
                    renderApp={(id, { showHeader }) => renderAppContent(id, showHeader, false)}
                  />
                </div>
              </div>

              {dock.floating.map((id, index) => (
                <FloatingWindow
                  key={id}
                  id={id}
                  defaultOffset={computeFloatingDefaultOffset(index)}
                  zIndex={getWindowZIndex(id)}
                  onFocus={() => focusFloatingApp(id)}
                  onDockBack={() => dockBackApp(id)}
                  onClose={() => closeFloatingApp(id)}
                >
                  {renderAppContent(id, false, true)}
                </FloatingWindow>
              ))}
            </>
          )}

          {externalYuanbaoOpen && (
            <FloatingWindow
              key={EXTERNAL_YUANBAO_KEY}
              id="yuanbao"
              title="元宝"
              badge="会外"
              defaultOffset={externalDefaultOffset}
              zIndex={getWindowZIndex(EXTERNAL_YUANBAO_KEY)}
              onFocus={() => focusWindowKey(EXTERNAL_YUANBAO_KEY)}
              onClose={() => setExternalYuanbaoOpen(false)}
            >
              <YuanbaoSidebar
                chat={externalChat}
                artifacts={externalArtifacts}
                onClose={() => setExternalYuanbaoOpen(false)}
                onSubmit={(text) => externalChat.ask(text)}
                showHeader={false}
                placeholder="和会外元宝聊聊"
                toastPlacement="top"
                detailOpen={externalDetailOpen}
                onDetailOpenChange={setExternalDetailOpen}
                hasActiveTasks={false}
                onOpenSubSession={handleOpenSubSession}
              />
            </FloatingWindow>
          )}

          {openSubSessionIds.map((id, index) => {
            const session = subSessions[id];
            if (!session) {
              return null;
            }
            return (
              <SubSessionWindow
                key={id}
                subSession={session}
                defaultOffset={computeSubSessionDefaultOffset(index)}
                zIndex={getWindowZIndex(id)}
                onFocus={() => focusWindowKey(id)}
                onClose={() => handleCloseSubSession(id)}
                onSync={handleSyncSubSession}
              />
            );
          })}
        </div>
      </div>

      {/* 视口右侧贴边吸附演示控制台 */}
      <div className={styles.demoBar}>
        <DemoToolbar
          onCommand={runCommand}
          taskSimulated={hasSimulatedTask}
          onToggleTaskSimulated={() => setHasSimulatedTask((active) => !active)}
          externalYuanbaoOpen={externalYuanbaoOpen}
          onToggleExternalYuanbao={toggleExternalYuanbao}
          meetingEnded={meetingStatus === "ended"}
          onLeaveMeeting={handleLeaveMeeting}
          onRejoinMeeting={handleRejoinMeeting}
        />
      </div>
    </div>
  );
}
