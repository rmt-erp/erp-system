import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  departmentApi,
  Department,
  CreateDepartmentDto,
  UpdateDepartmentDto,
} from "@/lib/api/departments";

const QK = "departments";

// ── Queries ───────────────────────────────────────────────────────────────────

export function useDepartments() {
  return useQuery<Department[]>({
    queryKey: [QK],
    queryFn: departmentApi.getAll,
  });
}

export function useDepartment(id: string) {
  return useQuery<Department>({
    queryKey: [QK, id],
    queryFn: () => departmentApi.getOne(id),
    enabled: !!id,
  });
}

// ── Mutations ─────────────────────────────────────────────────────────────────

export function useCreateDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateDepartmentDto) => departmentApi.create(dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [QK] });
      toast.success("Department created");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useUpdateDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, dto }: { id: string; dto: UpdateDepartmentDto }) =>
      departmentApi.update(id, dto),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [QK] });
      toast.success("Department updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}

export function useDeleteDepartment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => departmentApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [QK] });
      toast.success("Department deleted");
    },
    onError: (e: Error) => toast.error(e.message),
  });
}