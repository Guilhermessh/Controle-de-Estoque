# Controle de Estoque

Sistema web para controle de inventário de materiais de um setor, com busca unificada,
alerta de estoque mínimo e exportação de relatórios.

Desenvolvido por iniciativa própria para substituir o controle em planilhas do setor
onde trabalho, e hoje em uso pela equipe.

---

## O problema

O inventário do setor era mantido em **planilhas separadas, uma por armário**.

Para responder a uma pergunta simples — *"a gente ainda tem esse item?"* — era preciso
abrir a planilha do armário 12, procurar, fechar, abrir a do armário 13, procurar de novo,
e assim por diante, até achar ou desistir. Não havia busca, não havia visão geral, e não
havia como saber que um material estava acabando antes de ele acabar.

## A solução

Uma única base consultável, com busca por nome, categoria ou localização, retornando
o resultado imediatamente e informando em qual armário o item está.

| Antes | Depois |
|---|---|
| Uma planilha por armário | Uma base única |
| Busca abrindo arquivo por arquivo | Busca instantânea por nome, categoria ou local |
| Sem visão do total | Painel com totais por localização |
| Falta de material descoberta na hora do uso | Alerta automático de item abaixo do mínimo |
| Consolidação manual | Exportação do inventário em CSV |

---

## Funcionalidades

**Inventário**
- Cadastro, edição e exclusão de itens, com nome, categoria, quantidade, unidade,
  estoque mínimo, localização e observações.
- Ajuste rápido de quantidade pelos botões `+` e `−` direto na listagem, sem abrir formulário.
- Busca por texto combinada com filtros de categoria e de localização.

**Painel**
- Totais de itens cadastrados, de localizações em uso e de itens abaixo do mínimo.
- Agrupamento visual dos itens por armário/localização.
- Classificação automática de cada item em **Baixo**, **Médio** ou **OK**, calculada a
  partir da quantidade atual em relação ao estoque mínimo definido.

**Acesso**
- Autenticação por e-mail e senha, com proteção de rota: páginas internas redirecionam
  para o login quando não há sessão ativa.
- Mensagens de erro específicas por tipo de falha (senha incorreta, usuário inexistente,
  excesso de tentativas, ausência de conexão).
- Contas criadas apenas pelo administrador; não há cadastro público.

**Dados**
- Sincronização em tempo real: alterações feitas em um computador aparecem nos demais
  sem recarregar a página.
- Exportação do inventário completo em CSV compatível com Excel em português
  (separador `;` e BOM UTF-8, preservando acentuação).

---

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Interface | HTML5, CSS3 e JavaScript (ES6+), sem framework |
| Autenticação | Firebase Authentication (e-mail/senha) |
| Banco de dados | Cloud Firestore (NoSQL, com listeners em tempo real) |
| SDK | Firebase 9.23.0 (compat) |
| Ícones e fontes | Phosphor Icons, Google Fonts |

Aplicação de página estática, sem etapa de build e sem dependências de instalação.

---

## Estrutura do projeto

```
Controle-de-Estoque/
├── index.html              # Tela de login
├── dashboard.html          # Painel e listagem do estoque
├── css/
│   ├── style.css           # Estilos da tela de login
│   └── dashboard.css       # Estilos do painel
└── js/
    ├── firebaseconfig.js   # Inicialização do Firebase
    ├── auth.js             # Login, validação e tratamento de erros
    └── estoque.js          # CRUD, filtros, painel e exportação
```

---

## Modelo de dados

Coleção `estoque`, um documento por item:

| Campo | Tipo | Descrição |
|---|---|---|
| `nome` | string | Nome do item |
| `categoria` | string | Categoria para agrupamento e filtro |
| `quantidade` | number | Quantidade atual em estoque |
| `minimo` | number | Quantidade mínima antes do alerta |
| `unidade` | string | Unidade de medida (un., cx., pct.) |
| `localizacao` | string | Armário ou local de armazenamento |
| `observacao` | string | Anotações livres sobre o item |
| `criadoEm` | timestamp | Data de cadastro |
| `atualizadoEm` | timestamp | Data da última alteração |

---

## Como executar localmente

**1. Clone o repositório**

```bash
git clone https://github.com/Guilhermessh/Controle-de-Estoque.git
cd Controle-de-Estoque
```

**2. Configure o Firebase**

Crie um projeto no [Firebase Console](https://console.firebase.google.com), ative
**Authentication** (provedor e-mail/senha) e **Cloud Firestore**, e substitua as
credenciais em `js/firebaseconfig.js` pelas do seu projeto.

**3. Defina as regras de segurança do Firestore**

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /estoque/{documento} {
      allow read, write: if request.auth != null;
    }
  }
}
```

**4. Crie o usuário de acesso**

Em *Authentication → Users → Adicionar usuário*, no Console do Firebase. O cadastro pela
aplicação é intencionalmente desabilitado.

**5. Sirva os arquivos**

A autenticação do Firebase não funciona ao abrir o HTML direto pelo sistema de arquivos.
Use um servidor local:

```bash
python -m http.server 8000
```

E acesse `http://localhost:8000`.

---

## Capturas de tela

<!--
  Adicione aqui as imagens da tela de login, do painel e da listagem.
  Salve os arquivos em uma pasta docs/ e referencie assim:
      ![Painel](docs/painel.png)
  Importante: use dados fictícios nas capturas, nunca o inventário real.
-->

---

## Próximos passos

O sistema atende ao setor, mas a arquitetura atual tem limites que pretendo resolver
em uma segunda versão:

- **Histórico de movimentação.** Hoje o ajuste de quantidade sobrescreve o valor anterior,
  então não há registro de quem retirou o quê nem quando. A próxima versão terá uma tabela
  de movimentações, permitindo auditoria e relatório de consumo por período.
- **Migração para back-end próprio.** Reescrita da camada de dados como uma API REST em
  **Java com Spring Boot** e banco relacional **MySQL**, mantendo a interface atual e
  substituindo as chamadas ao Firestore por chamadas à API.
- **Modelo relacional.** Categoria e localização passam a ser tabelas próprias com chave
  estrangeira, em vez de texto repetido em cada item.
- **Testes automatizados** das regras de negócio, começando pelo cálculo de status de estoque.

---

## Licença

Distribuído sob a licença MIT. Veja [LICENSE](LICENSE).

## Autor

**Guilherme de Souza Sardinha**
[GitHub](https://github.com/Guilhermessh) · guilhermessh05@gmail.com
