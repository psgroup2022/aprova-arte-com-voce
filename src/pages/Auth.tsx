import React, { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import {
  AVISO_CONTA_SERVICO,
  MENSAGEM_CONTA_SERVICO,
  avisoDaUrl,
  ehContaDeServico,
  sair,
} from '@/lib/sessao';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Loader2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useToast } from '@/hooks/use-toast';

export const Auth = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  // Aviso de uma saída forçada (ex.: a conta do bot), vindo na URL da recarga.
  // Guardado no estado e tirado da URL, para não reaparecer ao recarregar.
  const location = useLocation();
  const [aviso] = useState(() => avisoDaUrl(location.search));
  useEffect(() => {
    if (avisoDaUrl(location.search)) navigate('/auth', { replace: true });
  }, [location.search, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      const { data, error } = isLogin
        ? await signIn(email, password)
        : await signUp(email, password);

      // A conta dos bots entra só pelos scripts: sai na hora, com o aviso.
      if (!error && ehContaDeServico(data.user?.email ?? email)) {
        await sair(supabase, { aviso: AVISO_CONTA_SERVICO });
        return;
      }

      if (error) {
        toast({
          title: 'Erro',
          description: error.message,
          variant: 'destructive',
        });
      } else {
        if (!isLogin) {
          toast({
            title: 'Sucesso',
            description: 'Conta criada! Verifique seu email para confirmar.',
          });
        } else {
          navigate('/');
        }
      }
    } catch {
      toast({
        title: 'Erro',
        description: 'Algo deu errado. Tente novamente.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <img src="/miracheck.svg" alt="MiraCheck" className="mx-auto h-7 w-auto" />
          <CardDescription>{isLogin ? 'Entre na sua conta' : 'Crie sua conta'}</CardDescription>
        </CardHeader>
        <CardContent>
          {aviso === AVISO_CONTA_SERVICO && (
            <div
              role="alert"
              data-testid="aviso-conta-servico"
              className="mb-4 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {MENSAGEM_CONTA_SERVICO}
            </div>
          )}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isLogin ? 'Entrar' : 'Criar conta'}
            </Button>
          </form>
          <div className="mt-4 text-center">
            <Button variant="link" onClick={() => setIsLogin(!isLogin)} className="text-sm">
              {isLogin ? 'Não tem conta? Criar conta' : 'Já tem conta? Fazer login'}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
