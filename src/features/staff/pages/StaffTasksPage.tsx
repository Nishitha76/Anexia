import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/Button';
import { staffTaskCreateSchema } from '@/lib/staffValidators';
import {
  createStaffTask,
  listStaffAssignees,
  listStaffTasks,
  updateStaffTask,
} from '@/services/staffService';
import type { StaffTaskStatus } from '@/types/staff';
import { useStaffAuth } from '../staffAuthContextValue';
import {
  StaffAccessDenied,
  StaffBadge,
  StaffPageHeader,
  StaffStateBox,
} from '../components/StaffUi';

type TaskCreateValues = z.input<typeof staffTaskCreateSchema>;

export function StaffTasksPage() {
  const { session, can, canAny } = useStaffAuth();
  const queryClient = useQueryClient();
  const [completionNotes, setCompletionNotes] = useState<Record<string, string>>({});
  const [actionError, setActionError] = useState<string | null>(null);

  const allowed = canAny(['tasks.view_own', 'tasks.manage']);
  const canManage = can('tasks.manage') || can('staff.manage');

  const tasksQuery = useQuery({
    queryKey: ['staff', 'tasks'],
    queryFn: listStaffTasks,
    enabled: allowed,
  });

  const assigneesQuery = useQuery({
    queryKey: ['staff', 'assignees'],
    queryFn: listStaffAssignees,
    enabled: allowed && canManage,
  });

  const form = useForm<TaskCreateValues>({
    resolver: zodResolver(staffTaskCreateSchema),
    defaultValues: {
      title: '',
      description: '',
      priority: 'normal',
      assignedTo: '',
      entityType: '',
      entityId: '',
      dueAt: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: TaskCreateValues) => {
      const parsed = staffTaskCreateSchema.parse(values);
      return createStaffTask({
        ...parsed,
        assignedTo: parsed.assignedTo || null,
        dueAt: parsed.dueAt || null,
      });
    },
    onSuccess: () => {
      setActionError(null);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['staff', 'tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'work-summary'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Unable to create task'),
  });

  const updateMutation = useMutation({
    mutationFn: (params: { taskId: string; status: StaffTaskStatus; completionNote?: string }) =>
      updateStaffTask(params),
    onSuccess: () => {
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['staff', 'tasks'] });
      void queryClient.invalidateQueries({ queryKey: ['staff', 'work-summary'] });
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : 'Unable to update task'),
  });

  if (!allowed) {
    return <StaffAccessDenied permissionLabel="tasks.view_own" />;
  }

  return (
    <div className="space-y-8">
      <StaffPageHeader
        title="Operational Tasks"
        description={
          canManage
            ? 'Assign packing, cycle-count, dispatch, or follow-up tasks across the active team.'
            : 'Update the status and completion notes of operational tasks assigned to you.'
        }
      />

      {actionError && (
        <div role="alert" className="rounded-btn bg-[#FBEBEC] p-3 text-xs text-status-error">
          {actionError}
        </div>
      )}

      {canManage && (
        <form
          onSubmit={form.handleSubmit((v) => createMutation.mutate(v))}
          className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
        >
          <h2 className="font-display text-2xl">Assign Operational Task</h2>
          <div className="mt-4 grid gap-4 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold">Task Title *</label>
              <input
                type="text"
                {...form.register('title')}
                placeholder="Cycle count Serum shelf in Main Warehouse"
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
              {form.formState.errors.title && (
                <p className="mt-1 text-xs text-status-error">
                  {form.formState.errors.title.message}
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold">Priority</label>
              <select
                {...form.register('priority')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              >
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold">Assign To</label>
              <select
                {...form.register('assignedTo')}
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              >
                <option value="">Myself</option>
                {(assigneesQuery.data ?? []).map((a) => (
                  <option key={a.userId} value={a.userId}>
                    {a.displayName} {a.department ? `(${a.department})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold">Instructions</label>
              <input
                type="text"
                {...form.register('description')}
                placeholder="Include batch numbers and expiry check"
                className="mt-1 h-10 w-full rounded-btn border border-line-strong bg-surface-ivory px-3 text-sm"
              />
            </div>
          </div>
          <div className="mt-4">
            <Button type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? 'Creating Task...' : 'Create & Assign Task'}
            </Button>
          </div>
        </form>
      )}

      <StaffStateBox
        isLoading={tasksQuery.isLoading}
        error={tasksQuery.error instanceof Error ? tasksQuery.error : null}
        isEmpty={(tasksQuery.data ?? []).length === 0}
        emptyTitle="No operational tasks assigned yet"
      >
        <div className="space-y-4">
          {(tasksQuery.data ?? []).map((task) => {
            const isOwnTask = task.assignedTo === session?.userId;
            return (
              <div
                key={task.id}
                className="rounded-card border border-line-subtle bg-surface-pearl p-5 shadow-soft"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-ink-primary">{task.title}</p>
                      <StaffBadge
                        tone={
                          task.priority === 'urgent' || task.priority === 'high'
                            ? 'warning'
                            : 'neutral'
                        }
                      >
                        {task.priority}
                      </StaffBadge>
                      <StaffBadge tone={task.status === 'completed' ? 'success' : 'brand'}>
                        {task.status}
                      </StaffBadge>
                    </div>
                    {task.description && (
                      <p className="mt-1 text-sm text-ink-secondary">{task.description}</p>
                    )}
                    <p className="mt-1 text-xs text-ink-secondary">
                      Assignee: {task.assignedStaffName ?? 'Unassigned'}
                      {task.completionNote ? ` · Note: ${task.completionNote}` : ''}
                    </p>
                  </div>
                </div>

                {(isOwnTask || canManage) &&
                  task.status !== 'completed' &&
                  task.status !== 'cancelled' && (
                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
                      <input
                        type="text"
                        aria-label={`Completion note for ${task.title}`}
                        placeholder="Optional completion note..."
                        value={completionNotes[task.id] ?? task.completionNote}
                        onChange={(e) =>
                          setCompletionNotes((p) => ({ ...p, [task.id]: e.target.value }))
                        }
                        className="h-9 min-w-[200px] flex-1 rounded-btn border border-line-strong bg-surface-ivory px-3 text-xs"
                      />
                      {task.status === 'pending' && (
                        <Button
                          variant="secondary"
                          className="min-h-[36px] px-3 text-xs"
                          disabled={updateMutation.isPending}
                          onClick={() =>
                            updateMutation.mutate({
                              taskId: task.id,
                              status: 'in_progress',
                              completionNote: completionNotes[task.id] ?? '',
                            })
                          }
                        >
                          Start Task
                        </Button>
                      )}
                      <Button
                        className="min-h-[36px] px-3 text-xs"
                        disabled={updateMutation.isPending}
                        onClick={() =>
                          updateMutation.mutate({
                            taskId: task.id,
                            status: 'completed',
                            completionNote: completionNotes[task.id] ?? '',
                          })
                        }
                      >
                        Mark Completed
                      </Button>
                    </div>
                  )}
              </div>
            );
          })}
        </div>
      </StaffStateBox>
    </div>
  );
}
