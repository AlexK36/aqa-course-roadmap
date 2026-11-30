# Модуль 20. CI/CD для автотестов: GitLab CI и Jenkins

**Неделя 20 · ~7 часов · цель грейда: Middle**

## Зачем этот модуль

Тест, который запускают только с ноутбука, не существует для команды. CI гоняет его на каждый MR и ночью, кладёт Allure в артефакты и пишет в чат, если red. Без этого нет оффера уровня middle.

## 1. Пайплайн

Пайплайн — граф job'ов. Для автотестов типично:

```
build → smoke → (allure) 
          ↘ nightly full
```

- **MR/PR**: быстрый smoke (API + критичный UI), 5–15 минут.
- **Nightly**: полный набор, несколько браузеров, интеграция с реальными соседями.
- **По расписанию / по кнопке**: прогон на UAT перед релизом.

Стадии идут последовательно, job внутри стадии — параллельно, если не указаны зависимости.

## 2. GitLab CI

Файл `.gitlab-ci.yml` в корне:

```yaml
stages: [build, test, report]

variables:
  GRADLE_OPTS: "-Dorg.gradle.daemon=false"

smoke:
  stage: test
  script:
    - ./gradlew test -Dgroups=smoke
  artifacts:
    when: always
    paths: [build/allure-results]
    expire_in: 7 days
  rules:
    - if: $CI_PIPELINE_SOURCE == "merge_request_event"
```

Секреты — в CI/CD Variables (masked, protected), не в yaml. `allow_failure: false` на smoke: красный smoke блокирует мерж.

Кэш Gradle (`cache: paths: [.gradle]`) ускоряет, но ключ кэша думайте, иначе соберёте чужие зависимости.

## 3. Jenkins

Два мира: Freestyle job (устаревает) и Jenkins Pipeline (`Jenkinsfile`):

```groovy
pipeline {
  agent any
  stages {
    stage('Test') {
      steps { sh './gradlew test' }
    }
  }
  post {
    always { archiveArtifacts 'build/reports/**' }
  }
}
```

Параметры job: стенд, браузер, набор тегов. Credentials plugin — для паролей. Blue Ocean / обычный UI — смотреть логи.

На собеседовании часто просят «расскажите, как у вас настроен Jenkins»: агент, нода с Docker, публикация Allure plugin, триггер по webhook из GitLab/Bitbucket.

## 4. Артефакты и отчёты

Сохраняйте всегда, в том числе на fail:

- Allure results;
- логи (`surefire`/`test` reports);
- скриншоты и логи UI при падении (видео сессии появится вместе с Selenoid в модуле 21);
- `build/reports`.

Allure Jenkins/GitLab plugin или отдельный job, который генерирует html. Без истории (executor + trend) отчёт беднее: не видно, что тест флакает третий день.

## 5. Уведомления и флаки

Письмо «сборка упала» без ссылки на отчёт и без имени сценария — шум. Сообщение: набор, число упавших, ссылка, кто сломал (git blame / MR).

Флаки в CI лечат не ретраем всего сьютa, а карантином (`@Tag("flaky")` не в smoke) и тикетом. Ретрай три раза маскирует дефект продукта.

## 6. Практика в этом модуле

- разобрать `.gitlab-ci.yml`: стадии, rules;
- решить, какие job должны блокировать MR;
- смоделировать публикацию артефактов при fail;
- отличить секрет от обычной переменной.

Big-задача — планировщик пайплайна: список job с тегами и длительностями, уложиться в лимит MR (например 15 минут), остальное — nightly.

## 7. Что проверяют на техническом собеседовании

- Показать `.gitlab-ci.yml` или Jenkinsfile.
- Что гоняется на PR, что ночью.
- Куда кладёте Allure и секреты.
- Что делаете с флаками в CI.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [GitLab CI/CD YAML](https://docs.gitlab.com/ee/ci/yaml/) |
| Документация | [GitLab: CI variables](https://docs.gitlab.com/ee/ci/variables/) |
| Документация | [Jenkins Pipeline](https://www.jenkins.io/doc/book/pipeline/) |
| Документация | [Jenkinsfile syntax](https://www.jenkins.io/doc/book/pipeline/syntax/) |
| Allure | [Allure: Jenkins / GitLab](https://allurereport.org/docs/integrations/) |

@video R1a-1JYfiQA GitLab CI/CD: основы pipeline — ADV-IT. `.gitlab-ci.yml`, stages, jobs. Дальше откройте GitLab docs и замените скрипт на `./gradlew test`.

## Чек-лист выхода из модуля

- [ ] Пишу job, который гоняет smoke на MR.
- [ ] Публикую Allure даже при падении.
- [ ] Секреты не в репозитории.
- [ ] Nightly отделён от PR-пайплайна.
- [ ] Флаки не прячу глобальным retry.
