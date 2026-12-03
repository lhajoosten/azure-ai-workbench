// Adapted from the shadcn/ui Radix Dropdown Menu pattern; see THIRD_PARTY.md.
import type { ComponentProps } from 'react';
import * as Menu from '@radix-ui/react-dropdown-menu';
import { Check } from 'lucide-react';
export const DropdownMenu = Menu.Root;
export const DropdownMenuTrigger = Menu.Trigger;
export const DropdownMenuRadioGroup = Menu.RadioGroup;
/** Portals keep menus outside dashboard overflow; Radix retains focus and keyboard control. */
export function DropdownMenuContent({
  children,
  className = 'menu-content',
  ...props
}: ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content sideOffset={9} collisionPadding={14} className={className} {...props}>
        {children}
      </Menu.Content>
    </Menu.Portal>
  );
}
export function DropdownMenuLabel({ children }: ComponentProps<typeof Menu.Label>) {
  return <Menu.Label className="menu-label">{children}</Menu.Label>;
}
export function DropdownMenuSeparator() {
  return <Menu.Separator className="menu-separator" />;
}
export function DropdownMenuRadioItem({
  children,
  ...props
}: ComponentProps<typeof Menu.RadioItem>) {
  return (
    <Menu.RadioItem className="menu-item" {...props}>
      <span className="menu-indicator">
        <Menu.ItemIndicator>
          <Check size={16} />
        </Menu.ItemIndicator>
      </span>
      {children}
    </Menu.RadioItem>
  );
}
export function DropdownMenuItem({ children, ...props }: ComponentProps<typeof Menu.Item>) {
  return (
    <Menu.Item className="menu-item" {...props}>
      {children}
    </Menu.Item>
  );
}
