import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Lock, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export const LoginPage = () => {
  const { user, initialized, loading, login, setupFirstAdmin } = useAuth();

  const [name, setName] = useState('管理員');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
        驗證登入狀態中...
      </div>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  const isSetupMode = !initialized;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isSetupMode) {
      if (password.length < 8) {
        setError('管理員密碼長度至少需要 8 個字元');
        return;
      }
      if (password !== confirmPassword) {
        setError('兩次輸入的密碼不一致');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (isSetupMode) {
        await setupFirstAdmin({ name: name.trim(), email: email.trim(), password });
      } else {
        await login({ email: email.trim(), password });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : isSetupMode ? '初始化失敗' : '登入失敗');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600 text-white font-bold text-base shadow-sm">
            HK
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">HKTV Mall OMS 管理後台</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              商戶訂單運單、產品 SKU 與營收毛利系統
            </p>
          </div>
        </div>

        <Card className="shadow-md">
          <CardHeader className="space-y-1.5">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                {isSetupMode ? (
                  <>
                    <UserPlus className="h-4 w-4 text-emerald-600" />
                    首次初始化管理員帳號
                  </>
                ) : (
                  <>
                    <Lock className="h-4 w-4 text-emerald-600" />
                    管理員登入
                  </>
                )}
              </CardTitle>
              <Badge variant="success" className="gap-1 text-[11px]">
                <ShieldCheck className="h-3 w-3" /> 私隱保護
              </Badge>
            </div>
            <CardDescription>
              {isSetupMode
                ? '系統偵測到尚未建立管理員，請設定你的登入電郵與密碼（僅此一次）。'
                : '運單含收件人個人資料，請先登入以存取訂單、PDF 與產品庫。'}
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {error && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}

              {isSetupMode && (
                <div className="space-y-1.5">
                  <Label htmlFor="adminName">管理員名稱</Label>
                  <Input
                    id="adminName"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="例如：Jason"
                    required
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email">登入電郵 (Email)</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">密碼</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete={isSetupMode ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSetupMode ? '至少 8 個字元' : '請輸入密碼'}
                  required
                />
              </div>

              {isSetupMode && (
                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">確認密碼</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="請再次輸入密碼"
                    required
                  />
                </div>
              )}

              <Button type="submit" className="w-full" disabled={submitting}>
                {submitting
                  ? '處理中...'
                  : isSetupMode
                    ? '建立管理員帳號並進入後台'
                    : '登入系統'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
