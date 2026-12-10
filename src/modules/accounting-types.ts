export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
export type Account = {
  id: string;
  organization_id: string;
  account_code: string;
  account_name: string;
  account_type: AccountType;
  normal_balance: 'debit' | 'credit';
  description: string | null;
  is_postable: boolean;
  is_system: boolean;
  is_active: boolean;
};
