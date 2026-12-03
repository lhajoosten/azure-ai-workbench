/** Academy-styled wrappers or the shadcn/ui Radix composition patterns. */
import * as Accordion from '@radix-ui/react-accordion';
import * as Dialog from '@radix-ui/react-dialog';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import * as SeparatorPrimitive from '@radix-ui/react-separator';
import { Slot } from '@radix-ui/react-slot';
import { ChevronDown, X } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

type ButtonProps = ComponentProps<'button'> & { asChild?: boolean };
/** Slot allows a link to keep navigation semantics while looking like a button. */
export function Button({
  asChild = false,
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={className} {...(asChild ? {} : { type })} {...props} />;
}
export function Card({ className = '', ...props }: ComponentProps<'article'>) {
  return <article className={'card ' + className} {...props} />;
}
export function Badge({ className = '', ...props }: ComponentProps<'span'>) {
  return <span className={'pill ' + className} {...props} />;
}
export function Separator() {
  return <SeparatorPrimitive.Root decorative className="study-separator" />;
}
export function Progress({ value, label }: { value: number; label: string }) {
  const bounded = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0;
  return (
    <ProgressPrimitive.Root className="study-progress" aria-label={label} value={bounded}>
      <ProgressPrimitive.Indicator
        className="study-progress-fill"
        style={{ transform: 'translateX(-' + (100 - bounded) + '%)' }}
      />
    </ProgressPrimitive.Root>
  );
}
export function StudyAccordion({
  items,
}: {
  items: readonly { id: string; title: string; body: ReactNode }[];
}) {
  return (
    <Accordion.Root type="multiple" className="study-accordion">
      {items.map((item) => (
        <Accordion.Item key={item.id} value={item.id}>
          <Accordion.Header>
            <Accordion.Trigger>
              {item.title}
              <ChevronDown size={16} aria-hidden="true" />
            </Accordion.Trigger>
          </Accordion.Header>
          <Accordion.Content>
            <div className="accordion-body">{item.body}</div>
          </Accordion.Content>
        </Accordion.Item>
      ))}
    </Accordion.Root>
  );
}
export function NavigationSheet({
  trigger,
  children,
  open,
  onOpenChange,
}: {
  trigger: ReactNode;
  children: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="study-overlay" />
        <Dialog.Content className="study-sheet">
          <div className="sheet-heading">
            <Dialog.Title>AI-200 Academy</Dialog.Title>
            <Dialog.Close asChild>
              <Button className="icon-btn" aria-label="Close navigation">
                <X size={20} />
              </Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="muted">Continue your studies.</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
