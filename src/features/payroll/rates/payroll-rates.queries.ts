import { queryOptions } from '@tanstack/react-query'
import {
  getOwnPayrollRates,
  getPayrollRates,
  getPayrollRatesHistory,
} from './payroll-rates.functions'

export const payrollRatesKey = ['payroll-rates'] as const

export const payrollRatesQuery = (actorId: string) =>
  queryOptions({
    queryKey: [...payrollRatesKey, actorId, 'current'],
    queryFn: () => getPayrollRates(),
    staleTime: 0,
    retry: false,
  })

export const payrollRatesHistoryQuery = (actorId: string, page: number) =>
  queryOptions({
    queryKey: [...payrollRatesKey, actorId, 'history', page],
    queryFn: () => getPayrollRatesHistory({ data: { page } }),
    staleTime: 15_000,
    retry: false,
  })

export const ownPayrollRatesQuery = (actorId: string) =>
  queryOptions({
    queryKey: [...payrollRatesKey, actorId, 'own'],
    queryFn: () => getOwnPayrollRates(),
    staleTime: 60_000,
    retry: false,
  })
