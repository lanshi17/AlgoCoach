import { useShallow } from 'zustand/react/shallow'
import { BarChart3, BookOpen, ChevronLeft, ChevronRight, Code2, LayoutDashboard, Moon, Settings, Sun, Trophy } from 'lucide-react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAppStore } from '@/stores/useAppStore'

type NavItem = { to: string; icon: typeof Code2; label: string }

const NAV_GROUPS: ReadonlyArray<{ label: string; items: ReadonlyArray<NavItem> }> = [
  {
    label: '训练',
    items: [
      { to: '/home', icon: LayoutDashboard, label: '学习空间' },
      { to: '/workspace', icon: Code2, label: '编码练习' },
    ],
  },
  {
    label: '档案',
    items: [
      { to: '/progress', icon: Trophy, label: '刷题进度' },
      { to: '/knowledge', icon: BarChart3, label: '知识图谱' },
      { to: '/notebook', icon: BookOpen, label: '学习笔记' },
    ],
  },
]

const SETTINGS_ITEM: NavItem = { to: '/settings', icon: Settings, label: '设置' }

function BrandMark() {
  return (
    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[10px] bg-ink-950 text-canvas">
      <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true">
        <path d="M7.4 5.4 3.6 10l3.8 4.6M12.6 5.4 16.4 10l-3.8 4.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="10" cy="10" r="1.4" fill="currentColor" />
      </svg>
    </span>
  )
}

/**
 * One navigation model, two shapes.
 *
 * Console routes use the measured 272px labelled rail: canvas background,
 * 36px pill rows, icon at 8px, and a weight change on hover. The workspace is a
 * dense three-pane surface, so it keeps the 68px icon rail regardless of the
 * stored preference; expanding it there squeezes the editor to an unusable width.
 */
export default function Sidebar() {
  const { pathname } = useLocation()
  const { sidebarExpanded, toggleSidebar, theme, toggleTheme } = useAppStore(useShallow(state => ({
    sidebarExpanded: state.sidebarExpanded,
    toggleSidebar: state.toggleSidebar,
    theme: state.theme,
    toggleTheme: state.toggleTheme,
  })))
  const compactRoute = pathname.startsWith('/workspace')
  const expanded = !compactRoute && sidebarExpanded

  const rowClass = (active: boolean) =>
    `relative flex h-9 w-full items-center rounded-full text-body tracking-cn transition-[background-color,color,font-weight] duration-150
     ${expanded ? 'pl-10 pr-3' : 'mx-auto w-10 justify-center'}
     ${active
      ? 'bg-line-100 font-medium text-text-primary'
      : 'font-normal text-text-secondary hover:bg-surface-muted hover:font-medium hover:text-text-primary'}`

  const iconClass = (active: boolean) =>
    `shrink-0 ${expanded ? 'absolute left-2 top-1/2 h-5 w-5 -translate-y-1/2' : 'h-5 w-5'} ${active ? 'text-text-primary' : 'text-text-muted'}`

  return (
    <aside
      className={`hidden h-full shrink-0 flex-col bg-canvas transition-[width] duration-200 md:flex
                  ${expanded ? 'w-[272px]' : 'w-[68px]'}`}
    >
      <div className={`flex h-[84px] shrink-0 items-center ${expanded ? 'gap-3 pl-6' : 'justify-center'}`}>
        <BrandMark />
        {expanded && (
          <span className="min-w-0 whitespace-nowrap">
            <span className="block text-body font-semibold tracking-cn text-text-primary">算法练习室</span>
            <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.14em] text-text-muted">AlgoCoach</span>
          </span>
        )}
      </div>

      <nav aria-label="主导航" className={`flex min-h-0 flex-1 flex-col overflow-y-auto pt-3 ${expanded ? 'px-5' : 'px-2.5'}`}>
        {NAV_GROUPS.map((group, index) => (
          <div key={group.label} className={index ? 'mt-5' : ''}>
            {expanded
              ? <p className="px-3 pb-2 text-meta font-normal tracking-cn text-text-muted">{group.label}</p>
              : index > 0 && <div className="mx-3 my-[18px] h-px bg-line-200" />}
            <div className="flex flex-col gap-1">
              {group.items.map(({ to, icon: Icon, label }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={to === '/home'}
                  title={expanded ? undefined : label}
                  aria-label={expanded ? undefined : label}
                  className={({ isActive }) => rowClass(isActive)}
                >
                  {({ isActive }) => (
                    <>
                      <Icon size={20} strokeWidth={1.5} className={iconClass(isActive)} />
                      {expanded && <span className="min-w-0 truncate">{label}</span>}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}

        <div className="mt-5">
          {expanded && <p className="px-3 pb-2 text-meta font-normal tracking-cn text-text-muted">系统</p>}
          <NavLink
            to={SETTINGS_ITEM.to}
            title={expanded ? undefined : SETTINGS_ITEM.label}
            aria-label={expanded ? undefined : SETTINGS_ITEM.label}
            className={({ isActive }) => rowClass(isActive)}
          >
            {({ isActive }) => (
              <>
                <Settings size={20} strokeWidth={1.5} className={iconClass(isActive)} />
                {expanded && <span className="min-w-0 truncate">{SETTINGS_ITEM.label}</span>}
              </>
            )}
          </NavLink>
        </div>
      </nav>

      <div className={`mb-4 flex flex-col gap-1 pt-3 ${expanded ? 'px-5' : 'px-2.5'}`}>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="切换主题"
          title={expanded ? undefined : '切换主题'}
          className={`${rowClass(false)} text-left`}
        >
          {theme === 'dark'
            ? <Sun size={20} strokeWidth={1.5} className={iconClass(false)} />
            : <Moon size={20} strokeWidth={1.5} className={iconClass(false)} />}
          {expanded && <span className="truncate">{theme === 'dark' ? '浅色模式' : '深色模式'}</span>}
        </button>

        {!compactRoute && (
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={sidebarExpanded ? '收起侧边栏' : '展开侧边栏'}
            aria-expanded={sidebarExpanded}
            title={expanded ? undefined : '展开侧边栏'}
            className={`${rowClass(false)} text-left`}
          >
            {sidebarExpanded
              ? <ChevronLeft size={20} strokeWidth={1.5} className={iconClass(false)} />
              : <ChevronRight size={20} strokeWidth={1.5} className={iconClass(false)} />}
            {expanded && <span className="truncate">收起侧栏</span>}
          </button>
        )}
      </div>
    </aside>
  )
}
