import React, { useId, useState } from 'react';

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

export interface TooltipProps {
  content: string;
  children: React.ReactElement;
  placement?: TooltipPlacement;
}

const placementClasses: Record<TooltipPlacement, string> = {
  top: 'bottom-full left-1/2 -translate-x-1/2 mb-2',
  bottom: 'top-full left-1/2 -translate-x-1/2 mt-2',
  left: 'right-full top-1/2 -translate-y-1/2 mr-2',
  right: 'left-full top-1/2 -translate-y-1/2 ml-2',
};

export function Tooltip({ content, children, placement = 'top' }: TooltipProps) {
  const id = useId();
  const tooltipId = `tooltip-${id.replace(/:/g, '')}`;
  const [visible, setVisible] = useState(false);

  const show = () => setVisible(true);
  const hide = () => setVisible(false);

  const child = React.cloneElement(children, {
    'aria-describedby': tooltipId,
    onMouseEnter: (e: React.MouseEvent) => {
      show();
      children.props.onMouseEnter?.(e);
    },
    onMouseLeave: (e: React.MouseEvent) => {
      hide();
      children.props.onMouseLeave?.(e);
    },
    onFocus: (e: React.FocusEvent) => {
      show();
      children.props.onFocus?.(e);
    },
    onBlur: (e: React.FocusEvent) => {
      hide();
      children.props.onBlur?.(e);
    },
  });

  return (
    <div className="relative inline-flex">
      {child}
      <div
        id={tooltipId}
        role="tooltip"
        className={[
          'absolute z-50 px-2.5 py-1.5 text-xs font-medium text-white bg-slate-800 rounded-md',
          'whitespace-nowrap pointer-events-none shadow-lg',
          'transition-opacity duration-200',
          placementClasses[placement],
          visible ? 'opacity-100' : 'opacity-0',
        ].join(' ')}
        aria-hidden={!visible}
      >
        {content}
      </div>
    </div>
  );
}

export default Tooltip;
