import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  createApplicationNote,
  deleteApplicationNote,
  listApplicationNotes,
  updateApplicationNote,
} from '@/generated/application-notes/application-notes'
import type { ApplicationNoteDetail } from '@/generated/model'
import { queryKeys } from './keys'

export const NOTE_MAX_LENGTH = 500

export function useNotes(applicationId: string) {
  return useQuery({
    queryKey: queryKeys.notes.list(applicationId),
    queryFn: async () =>
      ((await listApplicationNotes(applicationId)) ??
        []) as ApplicationNoteDetail[],
    enabled: !!applicationId,
  })
}

export function useNoteMutations(applicationId: string) {
  const queryClient = useQueryClient()
  const onSuccess = () =>
    queryClient.invalidateQueries({
      queryKey: queryKeys.notes.list(applicationId),
    })
  return {
    create: useMutation({
      mutationFn: (body: string) =>
        createApplicationNote(applicationId, { body }),
      onSuccess,
    }),
    update: useMutation({
      mutationFn: (vars: { noteId: string; body: string }) =>
        updateApplicationNote(applicationId, vars.noteId, { body: vars.body }),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: (noteId: string) =>
        deleteApplicationNote(applicationId, noteId),
      onSuccess,
    }),
  }
}
