# Contrações

Contador de contrações que abre no celular como app e funciona sem internet.

- Cronômetro: um toque quando começa, outro quando passa
- Média do intervalo e da duração (últimas 6)
- Fase estimada pelo ritmo: latente, ativa, transição, expulsiva
- Aviso de quando ir pra maternidade
- Tudo salvo no celular, com cópia opcional num repo **privado** do GitHub

A fase é uma estimativa. Quem confirma é a equipe de saúde, e a orientação dela vale mais que o app.

## De onde vêm os critérios

- [Manual MSD](https://www.msdmanuals.com/pt-br/casa/problemas-de-sa%C3%BAde-feminina/trabalho-de-parto-e-parto-normais/trabalho-de-parto): 1 h de contrações de 30 s ou mais, a cada 6 min ou menos, é hora de ligar
- [Cleveland Clinic](https://my.clevelandclinic.org/health/articles/9676-labor--delivery) e [Healthline](https://www.healthline.com/health/pregnancy/when-to-go-to-the-hospital-for-labor): a cada 5 min, durando 1 min, por 1 h

Os limites exatos entre as fases (45 s, 5 min 30 s, 3 min) são uma aproximação feita pra este app, em `logica.js`.

## Mexer no código

Sem build e sem dependência. `npm test` confere as contas. Mudou algum arquivo do app? Suba a versão em `sw.js`, senão o celular continua com o antigo.

## Fonte

[Rubik](https://github.com/googlefonts/rubik), licença SIL OFL 1.1 (`fontes/LICENCA-RUBIK.txt`).
