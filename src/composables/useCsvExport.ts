import { type Ref, ref } from 'vue'
import { authorDisplayName } from '@/components/ledger/author'
import { categoryView } from '@/components/ledger/format'
import { showToast } from '@/components/ledger/useToast'
import { buildTransactionsCsv } from '@/domain/csv'
import { today } from '@/domain/dates'
import { shareOrDownload } from '@/lib/shareFile'
import { useLedgerStore } from '@/stores/ledger'

const ALL_TIME = { from: '0000-01-01', to: '9999-12-31' }

export interface CsvExport {
  isExporting: Ref<boolean>
  exportCsv: () => Promise<void>
}

export function useCsvExport(): CsvExport {
  const ledger = useLedgerStore()
  const isExporting = ref(false)

  async function run(): Promise<void> {
    await ledger.init()
    const transactions = await ledger.getRepository().listTransactions(ALL_TIME)
    if (transactions.length === 0) {
      showToast('Chưa có giao dịch nào để xuất')
      return
    }
    const csv = buildTransactionsCsv(
      transactions.map((tx) => ({
        occurredOn: tx.occurredOn,
        kind: tx.kind,
        category: categoryView(ledger.categoryById(tx.categoryId)).name,
        amountVnd: tx.amountVnd,
        note: tx.note,
        author: authorDisplayName(tx.createdBy),
      })),
    )
    const name = `so-nha-${today(ledger.getClock())}.csv`
    const outcome = await shareOrDownload(new File([csv], name, { type: 'text/csv' }))
    if (outcome !== 'cancelled') showToast(`Đã xuất ${transactions.length} giao dịch`)
  }

  async function exportCsv(): Promise<void> {
    if (isExporting.value) return
    isExporting.value = true
    try {
      await run()
    } catch {
      showToast('Chưa xuất được file. Thử lại nhé.', { kind: 'error' })
    } finally {
      isExporting.value = false
    }
  }

  return { isExporting, exportCsv }
}
