# Como obter credenciais (para sair do mock)

## Efí Bank — Pix Open Finance
1. Conta Efí + aplicação criada no painel (dev.efipay.com.br).
2. Habilite os escopos `gn.opb.*` da API Open Finance na aplicação.
3. Baixe o certificado `.p12` (mTLS é obrigatório nas chamadas).
4. Preencha `EFI_CLIENT_ID`, `EFI_CLIENT_SECRET`, `EFI_CERT_PATH`, `EFI_ENV`.
Referência: dev.efipay.com.br/docs/api-open-finance/credenciais e
exemplos-integracao.efipay.com.br/pix-open-finance.

## Pluggy — agregador de dados/pagamentos
1. Conta em pluggy.ai → dashboard → crie uma aplicação (clientId/secret).
2. Sandbox: conector "Pluggy Sandbox", usuário `user-ok`, senha
   `password-ok`, MFA `123456` (docs.pluggy.ai/docs/guides/sandbox).
3. Preencha `PLUGGY_CLIENT_ID/SECRET`. Produção exige contrato e os
   conectores Open Finance reais.

## Mock-bank FAPI-BR (certificação/estudo)
- Raidiam mock-bank-os (GitLab) e luikyv/mock-bank (GitHub): suba localmente
  ou use o ambiente de certificação; aponte `MOCKBANK_BASE_URL`.
- Fluxo: discovery → DCR com SSA → consentimento → token FAPI-BR.

## Produção de verdade
Ser participante do Open Finance Brasil exige autorização do Banco Central,
registro no diretório, certificados ICP-Brasil e certificação funcional/
segurança. Alternativa prática: operar via ITP/agregador licenciado
(Efí, Pluggy etc.). Esta ferramenta não substitui esse processo.


## Ambientes separados (v0.2)

Sandbox e produção nunca compartilham credenciais: `EFI_SANDBOX_*` /
`EFI_PRODUCTION_*` e `PLUGGY_SANDBOX_*` / `PLUGGY_PRODUCTION_*`.
Certificado Efí: `*_CERT_P12_BASE64` (base64 do .p12) + `*_CERT_PASSWORD`,
ou `*_CERT_PEM`/`*_KEY_PEM`. Produção que move dinheiro exige
`confirmProduction: true`. Doação de teste: `DONATION_AMOUNT=0.01`,
`DONATION_PIX_KEY`/`DONATION_RECIPIENT_ID`.
