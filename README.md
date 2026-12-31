# Controle de Estoque

Sistema web para controle de estoque, patrimônio, eventos e empréstimos de um setor, com
histórico de movimentações, guias numeradas para impressão e relatórios em Excel.

Desenvolvido por iniciativa própria para substituir o controle em planilhas do setor
onde trabalho, e hoje em uso pela equipe.

**No ar:** [invcerimonial.vercel.app](https://invcerimonial.vercel.app) (acesso restrito à equipe)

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

A primeira versão resolvia a busca. A atual também registra tudo o que entra, sai ou muda
de lugar, com data e usuário.

| Antes | Depois |
|---|---|
| Uma planilha por armário | Uma base única para materiais, bebidas e patrimônio |
| Busca abrindo arquivo por arquivo | Busca instantânea por nome, categoria ou local |
| Sem visão do total | Painel com indicadores e mapa dos armários |
| Falta de material descoberta na hora do uso | Alerta de item abaixo do mínimo ou perto de vencer |
| Sem registro de quem retirou o quê | Histórico de movimentações com data e usuário |
| Volta dos eventos conferida de memória | Conferência do que voltou, quebrou ou se perdeu |
| Consolidação manual | Exportação para Excel com uma aba por assunto |

---

## Funcionalidades

**Visão geral**
- Totais de materiais, bebidas, bens patrimoniais e empréstimos ativos.
- Mapa dos armários, com a quantidade de itens e os alertas de cada um.
- Lista do que precisa de atenção: itens zerados ou abaixo do mínimo, validades próximas,
  empréstimos atrasados, bens em manutenção e eventos sem conferência.
- Gráfico de entradas e saídas dos últimos 30 dias.

**Materiais e bebidas**
- Cadastro, edição e exclusão de itens, com foto, categoria, quantidade, unidade,
  estoque mínimo, localização e observações.
- Bebidas controladas por lote e validade: a saída usa primeiro o lote que vence antes.
- Classificação automática em **Zerado**, **Abaixo do mínimo**, **Atenção** ou **Em estoque**.
- Busca combinada com filtros de categoria, local e status.
- Alteração de vários itens de uma vez.

**Patrimônio**
- Um registro por número de tombamento, sem permitir repetição.
- Transferência de local ou responsável, envio e retorno de manutenção, e baixa.

**Movimentações**
- Entrada, saída, transferência e ajuste, com vários itens na mesma operação.
- Cada operação gera uma guia numerada, pronta para imprimir e assinar.
- Estorno de lançamentos: o original continua no histórico.

**Eventos, empréstimos e inventário**
- Eventos com a lista do que saiu e a conferência do que voltou, quebrou, se perdeu ou foi consumido.
- Empréstimos com responsável, setor e prazo; a devolução repõe o estoque.
- Inventário por armário, com folha de contagem para impressão e ajuste das diferenças.

**Acesso e uso**
- Autenticação por e-mail e senha, com proteção de rota: as páginas internas redirecionam
  para o login quando não há sessão ativa.
- Contas criadas apenas pelo administrador; não há cadastro público.
- Sincronização em tempo real entre os computadores.
- Busca geral de itens, páginas e ações com `Ctrl + K`.
- Tema claro e escuro, e layout adaptado para celular.
- Exportação para Excel com resumo, materiais, bebidas, patrimônio, empréstimos, eventos
  e movimentações.

---

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Interface | HTML5, CSS3 e JavaScript (módulos ES), sem framework |
| Autenticação | Firebase Authentication (e-mail/senha) |
| Banco de dados | Cloud Firestore (NoSQL, com listeners em tempo real e transações) |
| SDK | Firebase 10.14.1 (modular, via CDN) |
| Planilhas | ExcelJS 4.4.0, carregado só na hora de exportar |
| Ícones e fontes | Lucide, Google Fonts (Geist) |
| Hospedagem | Vercel |

Aplicação de página estática, sem etapa de build e sem dependências de instalação.

---

## Estrutura do projeto

```
Controle-de-Estoque/
├── index.html              # Tela de login
├── dashboard.html          # Estrutura do painel
├── vercel.json             # URLs e cabeçalhos de segurança
├── css/
│   ├── tokens.css          # Cores, fontes e medidas dos temas
│   ├── base.css            # Estilos gerais
│   ├── components.css      # Botões, campos, tabelas e janelas
│   ├── app.css             # Layout do painel
│   └── login.css           # Tela de login
├── docs/                   # Capturas de tela
└── js/
    ├── firebase.js         # Inicialização do Firebase
    ├── login.js            # Login e mensagens de erro
    ├── app.js              # Sessão, menu, rotas e atalhos
    ├── nav.js              # Leitura e troca de rotas
    ├── store.js            # Estado da tela, atualizado em tempo real
    ├── ops.js              # Todas as gravações e regras de negócio
    ├── modulos.js          # Tipos de estoque, de movimentação e regras de status
    ├── export.js           # Planilhas em Excel
    ├── fotos.js            # Redução das fotos antes de salvar
    ├── ui.js               # Janelas, avisos e menus
    ├── util.js             # Datas, números e textos
    ├── backend/
    │   ├── firestore.js    # Acesso ao Firestore
    │   └── memoria.js      # Banco em memória do modo de teste
    └── views/              # Uma tela ou painel por arquivo
```

As telas não gravam direto no banco. Elas chamam as funções de `ops.js`, que validam os
dados e salvam o item e o histórico na mesma transação. Se algo falha, nada é gravado.

---

## Modelo de dados

| Coleção | O que guarda |
|---|---|
| `estoque` | Materiais |
| `bebidas` | Bebidas, com a lista de lotes e validades |
| `patrimonio` | Bens, com o tombamento como identificador |
| `categorias` | Categorias de cada estoque, com cor |
| `locais` | Armários e salas de cada estoque |
| `movimentacoes` | Histórico de entradas, saídas, transferências e ajustes |
| `guias` | Guias numeradas, com os itens de cada operação |
| `contadores` | Último número de guia usado no ano |
| `eventos` | Eventos, itens que saíram e resultado da conferência |
| `emprestimos` | Empréstimos, responsáveis, prazos e devoluções |
| `fotos` | Fotos maiores, carregadas só ao abrir o item |

Principais campos de um item em `estoque`:

| Campo | Tipo | Descrição |
|---|---|---|
| `nome` | string | Nome do item |
| `categoria` | string | Categoria para agrupamento e filtro |
| `quantidade` | number | Quantidade atual em estoque |
| `minimo` | number | Quantidade mínima antes do alerta |
| `unidade` | string | Unidade de medida (un., cx., pct.) |
| `localizacao` | string | Armário ou local de armazenamento |
| `observacao` | string | Anotações livres sobre o item |
| `foto` | string | Miniatura da foto, quando houver |
| `criadoEm` | timestamp | Data de cadastro |
| `atualizadoEm` | timestamp | Data da última alteração |

Em `bebidas` há também `marca`, `apresentacao` e `lotes`, em que cada lote tem validade
e quantidade.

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
credenciais em `js/firebase.js` pelas do seu projeto.

**3. Defina as regras de segurança do Firestore**

Um ponto de partida, que exige login e não deixa alterar nem apagar o histórico e as guias:

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{colecao}/{documento} {
      allow read, write: if request.auth != null
        && colecao in ['estoque', 'bebidas', 'patrimonio', 'categorias', 'locais',
                       'eventos', 'emprestimos', 'contadores', 'fotos'];
    }
    match /movimentacoes/{documento} {
      allow read, create: if request.auth != null;
    }
    match /guias/{documento} {
      allow read, create: if request.auth != null;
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

**Modo de teste:** depois de entrar, abra `http://localhost:8000/dashboard.html?demo`.
O sistema carrega uma cópia dos dados na memória, e nada do que for alterado ali é gravado
no banco.

---

## Capturas de tela

Imagens feitas com dados fictícios.

![Visão geral](docs/visao-geral.png)

![Lista de materiais](docs/materiais.png)

![Bebidas com lotes e validade](docs/bebidas.png)

---

## Próximos passos

O histórico de movimentação, que estava nesta lista na primeira versão, já foi feito.
O que ainda pretendo resolver:

- **Migração para back-end próprio.** Reescrita da camada de dados como uma API REST em
  **Java com Spring Boot** e banco relacional **MySQL**, mantendo a interface atual e
  substituindo as chamadas ao Firestore por chamadas à API.
- **Modelo relacional.** Categoria e localização já têm cadastro próprio, mas os itens ainda
  guardam o nome delas em texto. No banco relacional, passam a ser chaves estrangeiras.
- **Testes automatizados** das regras de negócio, começando pelo cálculo de status de estoque
  e pela saída por lote.

---

## Licença

Distribuído sob a licença MIT. Veja [LICENSE](LICENSE).

## Autor

**Guilherme de Souza Sardinha**
[GitHub](https://github.com/Guilhermessh) · guilhermessh05@gmail.com
