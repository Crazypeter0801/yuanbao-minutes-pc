import { useEffect, useLayoutEffect, useRef, useState, type FC } from 'react';
import { Pressable } from '@/components/common/Pressable';
import { demoMenus, type CommandItem, type DemoMenu } from '@/data/commands';
import styles from './index.module.scss';

interface DemoToolbarProps {
  /** 点了某条演示指令 */
  onCommand: (item: CommandItem) => void;
  /** 是否正在模拟进行中任务（一键开关控制顶部活动态/空闲态切换） */
  taskSimulated: boolean;
  /** 一键切换模拟进行中任务（开始 / 结束） */
  onToggleTaskSimulated: () => void;
  /** 是否已打开会外元宝独立窗口 */
  externalYuanbaoOpen: boolean;
  /** 一键切换会外元宝独立窗口（打开 / 关闭） */
  onToggleExternalYuanbao: () => void;
  /** 当前会议是否已结束 */
  meetingEnded: boolean;
  /** 离开会议（结束会中子会话并同步卡片到会外） */
  onLeaveMeeting: () => void;
  /** 重新入会（重置会中子会话再次演示） */
  onRejoinMeeting: () => void;
}

/**
 * 视口右侧贴边吸附演示控制台：
 * 模拟元宝发言 / 模拟用户发言 / 模拟交互功能 / 模拟任务一键开关 / 会外元宝窗口开关 / 离开与重新入会。
 */
export const DemoToolbar: FC<DemoToolbarProps> = ({
  onCommand,
  taskSimulated,
  onToggleTaskSimulated,
  externalYuanbaoOpen,
  onToggleExternalYuanbao,
  meetingEnded,
  onLeaveMeeting,
  onRejoinMeeting,
}) => {
  const [openKey, setOpenKey] = useState<DemoMenu['key'] | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openKey) {
      return undefined;
    }
    const onPointerDown = (event: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(event.target as Node)) {
        setOpenKey(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenKey(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openKey]);

  /** 菜单向左侧展开，同时按视口高度动态修正纵向偏移与最大高度，防止上下或右侧裁切 */
  const menuRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = menuRef.current;
    if (!openKey || !menu) {
      return undefined;
    }
    const fit = () => {
      menu.style.maxHeight = '';
      menu.style.top = '0px';
      const maxH = Math.max(180, Math.min(620, window.innerHeight - 32));
      menu.style.maxHeight = `${maxH}px`;
      const rect = menu.getBoundingClientRect();
      let shiftY = 0;
      if (rect.bottom > window.innerHeight - 16) {
        shiftY = window.innerHeight - 16 - rect.bottom;
      }
      if (rect.top + shiftY < 16) {
        shiftY = 16 - rect.top;
      }
      menu.style.top = `${Math.round(shiftY)}px`;
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [openKey]);

  const pick = (item: CommandItem) => {
    setOpenKey(null);
    onCommand(item);
  };

  const taskToggleLabel = taskSimulated ? '模拟任务：结束' : '模拟任务：开始';
  const externalYuanbaoLabel = externalYuanbaoOpen ? '会外元宝：已开' : '会外元宝：已关';

  return (
    <div className={styles.bar} ref={barRef} aria-label="演示控制台">
      {!meetingEnded && (
        <>
          {demoMenus.map((menu) => {
            const open = openKey === menu.key;
            return (
              <div className={styles.slot} key={menu.key}>
                {open && (
                  <div className={styles.menu} role="menu" aria-label={menu.label} ref={menuRef}>
                    {menu.groups.map((group, index) => (
                      <div className={styles.group} key={group.title ?? `group-${index}`}>
                        {group.title && <p className={styles.groupTitle}>{group.title}</p>}
                        <div className={styles.list}>
                          {group.items.map((item) => (
                            <Pressable
                              key={item.label}
                              className={styles.item}
                              onClick={() => pick(item)}
                              ariaLabel={item.label}
                            >
                              <span className={styles.itemText}>{item.label}</span>
                            </Pressable>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <Pressable
                  className={`${styles.button} ${open ? styles.buttonActive : ''}`}
                  onClick={() => setOpenKey(open ? null : menu.key)}
                  ariaLabel={menu.label}
                  ariaExpanded={open}
                >
                  <span className={`${styles.caret} ${open ? styles.caretOpen : ''}`} aria-hidden="true">
                    <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                      <path d="M7.5 3 4.5 6l3 3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </span>
                  <span className={styles.buttonText}>{menu.label}</span>
                </Pressable>
              </div>
            );
          })}

          {/* 一键开关模拟进行中任务：切换顶部元宝活动态 / 空闲态 */}
          <div className={styles.slot}>
            <Pressable
              className={`${styles.button} ${styles.toggleButton} ${taskSimulated ? styles.toggleButtonActive : ''}`}
              onClick={() => {
                setOpenKey(null);
                onToggleTaskSimulated();
              }}
              ariaLabel={taskToggleLabel}
              ariaExpanded={taskSimulated}
            >
              <span
                className={`${styles.toggleDot} ${taskSimulated ? styles.toggleDotActive : ''}`}
                aria-hidden="true"
              />
              <span className={styles.buttonText}>{taskToggleLabel}</span>
            </Pressable>
          </div>
        </>
      )}

      {/* 一键开关会外元宝独立窗口 */}
      <div className={styles.slot}>
        <Pressable
          className={`${styles.button} ${styles.toggleButton} ${externalYuanbaoOpen ? styles.toggleButtonActive : ''}`}
          onClick={() => {
            setOpenKey(null);
            onToggleExternalYuanbao();
          }}
          ariaLabel={externalYuanbaoLabel}
          ariaExpanded={externalYuanbaoOpen}
        >
          <span
            className={`${styles.toggleDot} ${externalYuanbaoOpen ? styles.toggleDotActive : ''}`}
            aria-hidden="true"
          />
          <span className={styles.buttonText}>{externalYuanbaoLabel}</span>
        </Pressable>
      </div>

      {/* 离开会议 / 重新入会 */}
      <div className={styles.slot}>
        {meetingEnded ? (
          <Pressable
            className={`${styles.button} ${styles.toggleButton} ${styles.toggleButtonActive}`}
            onClick={() => {
              setOpenKey(null);
              onRejoinMeeting();
            }}
            ariaLabel="重新入会"
          >
            <span className={`${styles.toggleDot} ${styles.toggleDotActive}`} aria-hidden="true" />
            <span className={styles.buttonText}>重新入会</span>
          </Pressable>
        ) : (
          <Pressable
            className={styles.button}
            onClick={() => {
              setOpenKey(null);
              onLeaveMeeting();
            }}
            ariaLabel="离开会议"
          >
            <span className={styles.buttonText}>离开会议</span>
          </Pressable>
        )}
      </div>
    </div>
  );
};
