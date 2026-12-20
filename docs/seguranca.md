# Segurança — FAPI-BR, mTLS e JWS (resumo honesto)

- **FAPI-BR** é o perfil de segurança do Open Finance Brasil: OAuth 2.0 +
  OpenID Connect endurecidos — PAR (Pushed Authorization Requests),
  `private_key_jwt` ou `tls_client_auth`, tokens vinculados ao certificado
  (mTLS-bound), response `code id_token`, JARM.
- **mTLS**: chamadas banco↔cliente usam certificado ICP-Brasil (transport) e
  certificado de assinatura para JWS das mensagens (ex.: payloads de
  pagamento/consentimento assinados).
- **DCR + SSA**: o cliente se registra dinamicamente apresentando o Software
  Statement Assertion emitido pelo diretório de participantes.
- **Neste projeto**: o mock simula os formatos e fluxos, mas NÃO implementa
  criptografia FAPI real (sem certificados, sem JWS). Os adaptadores Efí/
  Pluggy delegam essa camada ao provedor licenciado. Nunca coloque
  credenciais reais em código, logs ou no repositório — só em env/secret
  manager. Certificados `.p12/.pem` estão no `.gitignore`.
