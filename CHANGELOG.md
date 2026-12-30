# Changelog

## [0.46.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.45.1...v0.46.0) (2026-12-30)


### Features

* record a stage only when the chat shows it (spec 061) ([e9575c6](https://github.com/pedronastasi/manychat-ai-agent/commit/e9575c6b8eaccb6928a18ad6839f0f653261c7a9))


### Bug Fixes

* never stage a stage's flow twice on a nudge turn (spec 061) ([fecf5bb](https://github.com/pedronastasi/manychat-ai-agent/commit/fecf5bbf39881aeb4bd0472539e296838ed3a0d9))
* settle every claimed stage on the reply that is delivered (spec 061) ([dc55440](https://github.com/pedronastasi/manychat-ai-agent/commit/dc55440def7d0fdc3794590d41072cdd153611cf))
* tell the model when a held flow really goes out (spec 061) ([44647d6](https://github.com/pedronastasi/manychat-ai-agent/commit/44647d66a92ea445c1aee44e5264a1c1d59ee3f1))

## [0.45.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.45.0...v0.45.1) (2026-12-29)


### Bug Fixes

* **deps:** update patch dependencies ([c3694d5](https://github.com/pedronastasi/manychat-ai-agent/commit/c3694d58519ec830babead16b6bcce046f9e07d8))
* **deps:** update patch dependencies ([b4a699b](https://github.com/pedronastasi/manychat-ai-agent/commit/b4a699b18b6c849830067b1cd1c10ad8f6021d81))
* keep dev packages out of the runtime image ([cddfec4](https://github.com/pedronastasi/manychat-ai-agent/commit/cddfec448cad5e8cab1632230e10c10c459ed4bd))
* keep dev packages out of the runtime image ([b29c853](https://github.com/pedronastasi/manychat-ai-agent/commit/b29c85353de4cb11e70a6531bed8aa2402d21ccc))
* log a tool call the server refuses ([f1d014e](https://github.com/pedronastasi/manychat-ai-agent/commit/f1d014e301b52e99eebf3d2cd39eed58fabe5b55))


### Specs and Docs

* say which dev dependencies the image check allows (spec 033) ([9e07cce](https://github.com/pedronastasi/manychat-ai-agent/commit/9e07cce15d1804a71a272ae1b42f8070f760bd36))
* say why a failed stage rewrite is not a handoff (spec 061) ([c5906f4](https://github.com/pedronastasi/manychat-ai-agent/commit/c5906f4f287b97b5a59bab09520cf9865ec3b058))
* specify that a stage is recorded only when the chat shows it (spec 061) ([9e3ffb1](https://github.com/pedronastasi/manychat-ai-agent/commit/9e3ffb14a9014d9c9b33b90fa61ce87a8c253071))
* specify that a stage is recorded only when the chat shows it (spec 061) ([73a2790](https://github.com/pedronastasi/manychat-ai-agent/commit/73a27900d4b9d494710a4321c74c7bc626ef9e6c))


### Dependencies

* **deps:** update minor dependencies ([c624ea3](https://github.com/pedronastasi/manychat-ai-agent/commit/c624ea3388d23a93c8be9acf56d7174c3fff432b))
* **deps:** update minor dependencies ([16c2322](https://github.com/pedronastasi/manychat-ai-agent/commit/16c23221a45f4fe8e9b688471705457403bc9118))

## [0.45.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.44.1...v0.45.0) (2026-12-25)


### Features

* build the payment message from the catalog (spec 057) ([2c0ce7d](https://github.com/pedronastasi/manychat-ai-agent/commit/2c0ce7dbfa37ce8da7098a1a1cf3d0c952bb06e7))


### Bug Fixes

* keep warn optional on the tools' logger (spec 057) ([a5eb9c9](https://github.com/pedronastasi/manychat-ai-agent/commit/a5eb9c953674f242b9fdbabe3a8563602b6c89f4))
* refuse a payment text no offering would fill (spec 057) ([21b099b](https://github.com/pedronastasi/manychat-ai-agent/commit/21b099b00cae269aadd28e6d5e993798ce6343f9))


### Specs and Docs

* record PR 382 in spec 057 ([15c202f](https://github.com/pedronastasi/manychat-ai-agent/commit/15c202f117d605c0cefb16d82a1742ea52e1093e))

## [0.44.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.44.0...v0.44.1) (2026-12-25)


### Bug Fixes

* a contact who writes before the prospect write lands can be sent a flow ([976fe91](https://github.com/pedronastasi/manychat-ai-agent/commit/976fe912759182a5e13fac626ffef918db79bc92))
* open the sale as soon as the agent marks a contact as interested ([ce11a46](https://github.com/pedronastasi/manychat-ai-agent/commit/ce11a46a399ab6a7ef4243f772b8eb265122b1a0))


### Specs and Docs

* say a staged intent write counts everywhere the rule is stated ([3bb9e3c](https://github.com/pedronastasi/manychat-ai-agent/commit/3bb9e3cbda9279f2070f569f828a9bdda3f31735))

## [0.44.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.43.0...v0.44.0) (2026-12-24)


### Features

* an eval suite can be split into files, and a run can take part of it ([1cbe691](https://github.com/pedronastasi/manychat-ai-agent/commit/1cbe69199ba005b62d4ade1bed3c84dedd928119))
* an eval suite can be split into files, and a run can take part of it (specs/009) ([cb83672](https://github.com/pedronastasi/manychat-ai-agent/commit/cb83672d78c78c25dd7e558bec9835629183ef41))


### Bug Fixes

* a case file name is unique in its suite, and the eval header stays as it was ([81f948c](https://github.com/pedronastasi/manychat-ai-agent/commit/81f948c2d62e5be6a8ffc7f3fe93fbf7acd59b44))

## [0.43.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.42.2...v0.43.0) (2026-12-24)


### Features

* record a choice only when the chat names it (spec 060) ([ad49205](https://github.com/pedronastasi/manychat-ai-agent/commit/ad49205fd702196c9547ed6bfdf36fc1485947c5))
* record a choice only when the chat names it (spec 060) ([b6c7f3d](https://github.com/pedronastasi/manychat-ai-agent/commit/b6c7f3d62800f94dcf77f181539534c46bc3b71d))


### Specs and Docs

* list spec 056 among the amendments and verify the choice's figures (spec 057) ([63f3052](https://github.com/pedronastasi/manychat-ai-agent/commit/63f305225d91e694bd54768d6982213ff5b71483))
* list the gates a recorded choice passes among the amendments (spec 057) ([7c1343d](https://github.com/pedronastasi/manychat-ai-agent/commit/7c1343d1c5e39d671b0a6696f6ab3b9417836ef6))
* record PR 376 in spec 060 ([a9059a2](https://github.com/pedronastasi/manychat-ai-agent/commit/a9059a278ef66f6bc6b407874e13e8f70f390232))
* say when spec 056 still decides on the reply (spec 057) ([a9eb263](https://github.com/pedronastasi/manychat-ai-agent/commit/a9eb2636499d909283cce41ec60c9027c6039fbd))
* specify that choosing a payment method sends its link (spec 057) ([e53e92c](https://github.com/pedronastasi/manychat-ai-agent/commit/e53e92c5f2eb63fed1e27546cde4d33a37ac1b04))
* specify that choosing a payment method sends its link (spec 057) ([a30e220](https://github.com/pedronastasi/manychat-ai-agent/commit/a30e2208d2f1564c84e0468fa6a124da136797dc))

## [0.42.2](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.42.1...v0.42.2) (2026-12-24)


### Specs and Docs

* specify that a choice is recorded only when the chat shows it (spec 060) ([a22829f](https://github.com/pedronastasi/manychat-ai-agent/commit/a22829f5c1e28f1c77c6afd10260fd5417e107a4))

## [0.42.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.42.0...v0.42.1) (2026-12-24)


### Bug Fixes

* print the report's setup groups in a fixed order (spec 059) ([a3db49b](https://github.com/pedronastasi/manychat-ai-agent/commit/a3db49b75f1549766485e28d3541a07d8593741f))
* print the report's setup groups in a fixed order (spec 059) ([9606447](https://github.com/pedronastasi/manychat-ai-agent/commit/9606447b5b428ff809d58e889a73089c2f9bebe0))

## [0.42.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.41.1...v0.42.0) (2026-12-24)


### Features

* compare setups offline and report from first message to purchase (spec 059) ([8129d91](https://github.com/pedronastasi/manychat-ai-agent/commit/8129d91579f9d4bbf8b88d39d45b584ebdaa3a8f))
* compare setups offline and report from first message to purchase (spec 059) ([2480810](https://github.com/pedronastasi/manychat-ai-agent/commit/2480810e6261ad759bec404daa60657050bf9f22))


### Bug Fixes

* count two buyers at the same instant as two purchases (spec 059) ([536b279](https://github.com/pedronastasi/manychat-ai-agent/commit/536b279126b71b108c1576ea1e72d34a8db3890e))


### Specs and Docs

* record PR 369 in spec 059 ([49f9605](https://github.com/pedronastasi/manychat-ai-agent/commit/49f9605b7a018267b880e9225e387ef376307121))

## [0.41.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.41.0...v0.41.1) (2026-12-24)


### Specs and Docs

* group a contact by one rule, whoever had bought (spec 059) ([6f7d2f3](https://github.com/pedronastasi/manychat-ai-agent/commit/6f7d2f343a72fd53dd9640e35a337c74eea7e5cb))
* make the samples of spec 059 valid JSON ([29e16a4](https://github.com/pedronastasi/manychat-ai-agent/commit/29e16a43a8ae1aba96f61976c3e0de2494c566be))
* specify offline comparison and the production report (spec 059, ADR-0031) ([6d3a485](https://github.com/pedronastasi/manychat-ai-agent/commit/6d3a4859043db4e0446fd98055ca3ae04c9df4e1))
* **specs:** ask for the totals when a period has no prospect ([2fe11ae](https://github.com/pedronastasi/manychat-ai-agent/commit/2fe11ae23a9c738533b0a592625d3dc4f7eb8797))
* **specs:** invented price has no interval to verify ([2b4d53b](https://github.com/pedronastasi/manychat-ai-agent/commit/2b4d53b02574489c10c79f65038643327dc43ae6))
* **specs:** round the detection table up and settle when the tag is required ([b54f5cc](https://github.com/pedronastasi/manychat-ai-agent/commit/b54f5cca2c668e154f663d324e60bd33af5144cd))
* tell an earlier buyer by the first message, not the prospect write (spec 059) ([59bed4e](https://github.com/pedronastasi/manychat-ai-agent/commit/59bed4ebd43cac48f1ba507887597aac979faede))

## [0.41.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.40.2...v0.41.0) (2026-12-24)


### Features

* treat English as a working note where the tenant does not write it (spec 001) ([84014b5](https://github.com/pedronastasi/manychat-ai-agent/commit/84014b5f11aa343184138d5e7bc46488388b4d09))
* treat English as a working note where the tenant does not write it (spec 001) ([0411ab2](https://github.com/pedronastasi/manychat-ai-agent/commit/0411ab2101471784f3a2b7745bedac6d036c8025))


### Specs and Docs

* treat English as a working note where the tenant does not write it (spec 001) ([a277602](https://github.com/pedronastasi/manychat-ai-agent/commit/a277602cc628c7bf5d7764ab2456c9fa971d8f65))

## [0.40.2](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.40.1...v0.40.2) (2026-12-23)


### Bug Fixes

* catch notes about emoji and keep the question a stray mark hid ([64070ce](https://github.com/pedronastasi/manychat-ai-agent/commit/64070ce28c0cb3d8e9d0390a1e6d3bbff8dbfc96))
* keep a question that ends in an abbreviation or an ellipsis before its emoji ([925e43c](https://github.com/pedronastasi/manychat-ai-agent/commit/925e43c9cc4ef272b80c811770fe0cbde5cafe57))
* read three typed dots as an ellipsis, not the end of a sentence ([20f3357](https://github.com/pedronastasi/manychat-ai-agent/commit/20f33570878bc3e211d172cda14dc62b370b25e5))

## [0.40.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.40.0...v0.40.1) (2026-12-23)


### Bug Fixes

* price openai:gpt-transcribe for the budget cap ([0812f3f](https://github.com/pedronastasi/manychat-ai-agent/commit/0812f3fec70ac2f26865e9c1b0a5ac904a333490))
* price openai:gpt-transcribe for the budget cap ([e0b3781](https://github.com/pedronastasi/manychat-ai-agent/commit/e0b378178a6349a20d330a299aa6c08f0638fd83))

## [0.40.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.39.0...v0.40.0) (2026-12-22)


### Features

* record a payment link the reply carries when the model did not (spec 056) ([ff683dc](https://github.com/pedronastasi/manychat-ai-agent/commit/ff683dcce22582399fe5f0d72d86668a9a2d85d2))
* record a payment link the reply carries when the model did not (spec 056) ([dbe97e9](https://github.com/pedronastasi/manychat-ai-agent/commit/dbe97e907fa88e8d692ef8a12a5aacd7a567dcae))


### Specs and Docs

* record PR 359 in spec 056 ([97e83de](https://github.com/pedronastasi/manychat-ai-agent/commit/97e83deff044c9df2a15d41a686d2bce424bd3b7))

## [0.39.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.38.4...v0.39.0) (2026-12-22)


### Features

* let a tenant declare the steps of its sale and pick the next one (spec 055) ([3fedc1f](https://github.com/pedronastasi/manychat-ai-agent/commit/3fedc1f80467c636563e434dd0f81578930c0736))


### Specs and Docs

* record PR 357 in spec 055 ([eb11cf8](https://github.com/pedronastasi/manychat-ai-agent/commit/eb11cf8ce13e60cdc3a3672fc6940c4397821ab0))
* settle three open points in the payment message spec (spec 057) ([fddb83c](https://github.com/pedronastasi/manychat-ai-agent/commit/fddb83c01a2ae53bf5dab0434079b27276552d09))
* specify the built payment message and the quiet opening turn ([a71859b](https://github.com/pedronastasi/manychat-ai-agent/commit/a71859b61f052b0b4a240409f9c47044ea456eb7))

## [0.38.4](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.38.3...v0.38.4) (2026-12-22)


### Specs and Docs

* say what a recorded payment link means for transfers and handoffs (spec 056) ([a47b6c7](https://github.com/pedronastasi/manychat-ai-agent/commit/a47b6c7e8afe73ab946e6eb5fd06a56c3d7fc87e))

## [0.38.3](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.38.2...v0.38.3) (2026-12-22)


### Specs and Docs

* record the measured baseline and targets in spec 055 ([1817900](https://github.com/pedronastasi/manychat-ai-agent/commit/18179007544f046d3dd637898857f1f8456783a4))
* record the measured baseline and targets in spec 055 ([d677461](https://github.com/pedronastasi/manychat-ai-agent/commit/d67746120774ceca7d52f69738b7740e53814640))
* specify recording a payment link from the reply (spec 056) ([a234b57](https://github.com/pedronastasi/manychat-ai-agent/commit/a234b57fe139be335e9eda1ee9eaf2da3c1a6adf))
* specify recording a payment link from the reply (spec 056) ([a5070cf](https://github.com/pedronastasi/manychat-ai-agent/commit/a5070cf2d2d22452bde8ff054deaf4567e40c9fd))


### Dependencies

* **deps:** build the docs site with vite 6.4.6 ([33aec2b](https://github.com/pedronastasi/manychat-ai-agent/commit/33aec2bc9fe7db1fb4eb2c03b0209b602d901194))
* **deps:** build the docs site with vite 6.4.6 ([7701a4e](https://github.com/pedronastasi/manychat-ai-agent/commit/7701a4eb7c105c40ab4dc69acbf5a6bb0308fd0d))

## [0.38.2](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.38.1...v0.38.2) (2026-12-22)


### Bug Fixes

* remove reply field names written alone on a line ([964054a](https://github.com/pedronastasi/manychat-ai-agent/commit/964054add8aa85a577b02a84fc4debc7be5eab74))
* remove reply field names written alone on a line ([f5c0e2c](https://github.com/pedronastasi/manychat-ai-agent/commit/f5c0e2c49110b055c8d0d268b0fa1ea2be075643))
* repeat the field-echo strip until none is left ([913e94f](https://github.com/pedronastasi/manychat-ai-agent/commit/913e94ffcf4409a2d83d6117ca26c7466f69e422))


### Specs and Docs

* bound proposals by the history window in spec 055 ([062649c](https://github.com/pedronastasi/manychat-ai-agent/commit/062649c97df11ceca1003edbb5f6b116044a3fa1))
* say that prepared still opens the payment link in spec 055 ([0d211a7](https://github.com/pedronastasi/manychat-ai-agent/commit/0d211a7362415b8107cdfb92bb12bb1477e452e8))
* specify the server deciding the next step of the sale (spec 055) ([894966d](https://github.com/pedronastasi/manychat-ai-agent/commit/894966d0ebadcc1975af898c8720a6cba40beb8c))
* specify the server deciding the next step of the sale (spec 055) ([3c3a0fc](https://github.com/pedronastasi/manychat-ai-agent/commit/3c3a0fcd289ad46213596233a5f2eadd9488c7dc))

## [0.38.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.38.0...v0.38.1) (2026-12-22)


### Bug Fixes

* **deps:** update minor dependencies ([5aa425f](https://github.com/pedronastasi/manychat-ai-agent/commit/5aa425f1da426fa4ac67342544399f7dc666f927))


### Dependencies

* **deps:** lock file maintenance ([d664ff6](https://github.com/pedronastasi/manychat-ai-agent/commit/d664ff6241b0f2870440e289680932dceb9d09c7))
* **deps:** lock file maintenance ([7c68752](https://github.com/pedronastasi/manychat-ai-agent/commit/7c68752c87c6313d202258d53b925bc0821bac36))

## [0.38.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.37.0...v0.38.0) (2026-12-22)


### Features

* fire a conversion event when the contact's first offering is recorded ([81415f2](https://github.com/pedronastasi/manychat-ai-agent/commit/81415f267b1fdd45263c44328f75809ed550b59f))
* fire a conversion event when the contact's first offering is recorded ([8437a6b](https://github.com/pedronastasi/manychat-ai-agent/commit/8437a6b233e2318fc9402d57a0ec303b2ffc15ee))


### Bug Fixes

* **deps:** update dependency manychat-sdk to ^0.2.0 ([dbe96e9](https://github.com/pedronastasi/manychat-ai-agent/commit/dbe96e9ed3c60ca14cbf02919216ae71a2291ca5))
* **deps:** update dependency manychat-sdk to ^0.2.0 ([0a6e7cc](https://github.com/pedronastasi/manychat-ai-agent/commit/0a6e7cc026c11ece4769840e724b49ece3340ef6))


### Dependencies

* **deps:** update patch dependencies ([f98bb41](https://github.com/pedronastasi/manychat-ai-agent/commit/f98bb414b2eabb4464e4b246d70a7e6a01dc0828))
* **deps:** update patch dependencies ([33597da](https://github.com/pedronastasi/manychat-ai-agent/commit/33597da1f0fb329914b4c33866a9f9cdedc57a38))
* **deps:** update pnpm to v12.30.1 ([7b35116](https://github.com/pedronastasi/manychat-ai-agent/commit/7b35116d65beee3c3e1cb9b1903db658b97cad6b))
* **deps:** update pnpm to v12.30.1 ([e595488](https://github.com/pedronastasi/manychat-ai-agent/commit/e59548887d7bf63fe6fe326260bb2b511a4cae11))

## [0.37.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.36.6...v0.37.0) (2026-12-11)


### Features

* **plugins:** offer a read tool that declares contact: false on every turn ([946feb0](https://github.com/pedronastasi/manychat-ai-agent/commit/946feb0d71ffd453d9baa18e4e146e3acc90d5cb))
* **plugins:** offer a read tool that declares contact: false on every turn ([6ed9130](https://github.com/pedronastasi/manychat-ai-agent/commit/6ed9130ab3900e2f14013b688ac787c737418491))


### Bug Fixes

* **deps:** update minor dependencies ([97edbd7](https://github.com/pedronastasi/manychat-ai-agent/commit/97edbd7c9d524ca7716ea17570d05cdb3782844b))
* **deps:** update minor dependencies ([43943ea](https://github.com/pedronastasi/manychat-ai-agent/commit/43943eaf2a24b56f91b2b878ddb42a0f65452d48))
* **plugins:** let definePlugin take a contact-free read tool ([a22d9fc](https://github.com/pedronastasi/manychat-ai-agent/commit/a22d9fcab001bb3816aecacb8aacc6fea39a19b8))


### Specs and Docs

* **specs:** carve contact-free reads out of specs/036's call contents ([bb4cdce](https://github.com/pedronastasi/manychat-ai-agent/commit/bb4cdcef495476dbf46b9e6d35dd598a238b620d))
* **specs:** record pull request 337 on spec 054 ([4a7af89](https://github.com/pedronastasi/manychat-ai-agent/commit/4a7af89a996322d75137fa57f73894329e6d4aad))

## [0.36.6](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.36.5...v0.36.6) (2026-12-06)


### Bug Fixes

* drop a database error's query values from every log line (specs/017) ([baecd4c](https://github.com/pedronastasi/manychat-ai-agent/commit/baecd4cb7307c2c21c689d72c834fdf0a115058f))
* drop a database error's query values from every log line (specs/017) ([758677a](https://github.com/pedronastasi/manychat-ai-agent/commit/758677a4e47065522c04477aab9b1cc07bc832dd))

## [0.36.5](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.36.4...v0.36.5) (2026-12-05)


### Bug Fixes

* **deps:** update patch dependencies ([cab9443](https://github.com/pedronastasi/manychat-ai-agent/commit/cab94431aeba603c42a2bccdd74bf6cac1241b93))
* **deps:** update patch dependencies ([c5b0fdb](https://github.com/pedronastasi/manychat-ai-agent/commit/c5b0fdb6f314556a4013496afa6561a4b481372f))


### Specs and Docs

* **specs:** narrow 010/011 verification to the tested pin (C8) ([85ad56c](https://github.com/pedronastasi/manychat-ai-agent/commit/85ad56cf9b9f736cd2f0df77f3700eed59eddc17))


### Dependencies

* **deps:** lock file maintenance ([f7387ff](https://github.com/pedronastasi/manychat-ai-agent/commit/f7387ff37f0408007d726b9db9b87f2f2f1df30f))
* **deps:** lock file maintenance ([c3b1e7c](https://github.com/pedronastasi/manychat-ai-agent/commit/c3b1e7c47b57a3628b4b7dfc9512ab5e1df78f2c))
* **deps:** update pnpm to v12.26.0 ([60a061f](https://github.com/pedronastasi/manychat-ai-agent/commit/60a061f9481e8b8929f7107e8a67a063852a52ae))
* **deps:** update pnpm to v12.26.0 ([98e7993](https://github.com/pedronastasi/manychat-ai-agent/commit/98e799338a9dd15c3225825ce72c22a5aa712960))

## [0.36.4](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.36.3...v0.36.4) (2026-12-05)


### Bug Fixes

* **deps:** update minor dependencies ([92f2eaf](https://github.com/pedronastasi/manychat-ai-agent/commit/92f2eaf18f092a01cf747428ea65bc49b9d7b54b))
* **deps:** update minor dependencies ([d5b9681](https://github.com/pedronastasi/manychat-ai-agent/commit/d5b9681f4845ecd6d8f3ee036dcb14245a2d3123))


### Specs and Docs

* bring spec 026 up to 0.36.0 and scope the first Python release ([9823093](https://github.com/pedronastasi/manychat-ai-agent/commit/9823093b65991132c6dd8bc4116661b92c9ab346))
* describe the shared release job and spec-index header ([ca4761d](https://github.com/pedronastasi/manychat-ai-agent/commit/ca4761dc7d81d8bea704cac4042ac127f744164e))
* leave 051 out of the first Python release, with 016 that grades it ([0059e13](https://github.com/pedronastasi/manychat-ai-agent/commit/0059e13a6ce7cab8ded22077855da55f561f3e4d))


### Dependencies

* **deps:** lock file maintenance ([c4637ea](https://github.com/pedronastasi/manychat-ai-agent/commit/c4637ea15885983f5dbd67b1f894c2ee8b492297))
* **deps:** lock file maintenance ([61e1cf7](https://github.com/pedronastasi/manychat-ai-agent/commit/61e1cf79f7b04ca15d548f28d49cc59df9fd6191))

## [0.36.3](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.36.2...v0.36.3) (2026-11-21)


### Bug Fixes

* **docker:** install corepack on node 26, which no longer bundles it ([6220ca2](https://github.com/pedronastasi/manychat-ai-agent/commit/6220ca27ba0da9defb7a8e65f83d70b8e2c2064c))
* **docker:** install corepack on node 26, which no longer bundles it ([94fe991](https://github.com/pedronastasi/manychat-ai-agent/commit/94fe991d036621b358c3df3c2ffa3ac3aa52137d))

## [0.36.2](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.36.1...v0.36.2) (2026-11-20)


### Dependencies

* **deps:** lock file maintenance ([387c444](https://github.com/pedronastasi/manychat-ai-agent/commit/387c4449b4ca7d8268286fc9a671dababc5a04d6))
* **deps:** lock file maintenance ([592a333](https://github.com/pedronastasi/manychat-ai-agent/commit/592a3339e7d1f0d632ba2a4d2ee04fe4e7f5da8d))
* **deps:** update postgres docker tag to v19 ([3e4ab23](https://github.com/pedronastasi/manychat-ai-agent/commit/3e4ab232109e93cf74a8bfe84c781b7fb851baea))

## [0.36.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.36.0...v0.36.1) (2026-11-20)


### Bug Fixes

* **deps:** update minor dependencies ([f38bbb2](https://github.com/pedronastasi/manychat-ai-agent/commit/f38bbb2ebafa008727affddf660fbc6b99ac886d))
* **deps:** update minor dependencies ([820832b](https://github.com/pedronastasi/manychat-ai-agent/commit/820832bd9d685b5eea58bbf772028e7770630364))
* **deps:** update minor dependencies ([517323b](https://github.com/pedronastasi/manychat-ai-agent/commit/517323ba4bb43a683157ee4cdbce01408ba0d7d2))
* **deps:** update minor dependencies ([0b63fda](https://github.com/pedronastasi/manychat-ai-agent/commit/0b63fdad09ba3f11cd74f66d011474a63b6c0900))


### Dependencies

* **deps:** lock file maintenance ([630245f](https://github.com/pedronastasi/manychat-ai-agent/commit/630245f462c2be33753588ad599313d386379f65))
* **deps:** lock file maintenance ([6a2fd30](https://github.com/pedronastasi/manychat-ai-agent/commit/6a2fd304bae0021761dc4249e558f503c56df3e1))
* **deps:** update patch dependencies ([92faecb](https://github.com/pedronastasi/manychat-ai-agent/commit/92faecbe1c977135406e9bd2ad66ae7d71bec4d7))
* **deps:** update patch dependencies ([ce3b307](https://github.com/pedronastasi/manychat-ai-agent/commit/ce3b307f38ff6b9c729b25d2176911fdd93992b1))
* **deps:** update patch dependencies ([efde86c](https://github.com/pedronastasi/manychat-ai-agent/commit/efde86c474bbca298e407d84a7bc62d6c1f58f4a))
* **deps:** update patch dependencies ([02234ab](https://github.com/pedronastasi/manychat-ai-agent/commit/02234abf7569ab8908e30cc5036249f0b2cb5127))
* **deps:** update pnpm to v12.21.0 ([f32b93c](https://github.com/pedronastasi/manychat-ai-agent/commit/f32b93c283616f30f366bb587b279e1d8ba137f3))
* **deps:** update pnpm to v12.21.0 ([80daaeb](https://github.com/pedronastasi/manychat-ai-agent/commit/80daaebc5f07941f328d1c8f1553eee88d9b9fda))

## [0.36.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.35.0...v0.36.0) (2026-11-10)


### ⚠ BREAKING CHANGES

* the manychat-ai-agent/testing export changes shape:
    - mockModel returns { model, calls } where model is a LangChain chat-model
      handle and each call records the LangChain messages and a normalized
      prompt and tools, not AI SDK call options.
    - hangingModel returns a LangChain chat-model handle.
    - mockTranscriptionModel returns a Transcriber.
    - buildTools returns AgentTools (exported): read a tool's schema from
      tool.schema, not tool.inputSchema, and convert it with Zod's
      z.toJSONSchema instead of the AI SDK's asSchema.
* buildTools returns LangChain tools: a tool's schema is tool.schema, not tool.inputSchema, and it runs through LangChain, not an AI SDK execute.

### Bug Fixes

* **deps:** update dependency postgres to v4 ([f67cf9c](https://github.com/pedronastasi/manychat-ai-agent/commit/f67cf9ce23d2d6fef810111bf6ccec9ac7ffcfee))
* **deps:** update dependency postgres to v4 ([1ccacfe](https://github.com/pedronastasi/manychat-ai-agent/commit/1ccacfe5d1f278751472c08ffa9970480cd8e4c7))
* hand File an ArrayBuffer-backed copy of the audio under @types/node 26 ([5633c5a](https://github.com/pedronastasi/manychat-ai-agent/commit/5633c5aff18c47f8e3f2fa6a874d50ecae5aadce))
* hand File an ArrayBuffer-backed copy of the audio under @types/node 26 ([c92fba2](https://github.com/pedronastasi/manychat-ai-agent/commit/c92fba2b71a6e0b951a15ffcbd8a938c8095e20c))


### Refactors

* remove the AI SDK; fakes are LangChain chat models (spec 053) ([57416c5](https://github.com/pedronastasi/manychat-ai-agent/commit/57416c53a6756c1a35d75a246b98926303e03273))
* the mock is a LangChain chat model (spec 053) ([48ce549](https://github.com/pedronastasi/manychat-ai-agent/commit/48ce5491f26bdc9f546bd0149fc034937c55d7f4))
* the mock is a LangChain chat model (spec 053) ([d5ccc74](https://github.com/pedronastasi/manychat-ai-agent/commit/d5ccc748647bf3aee6e4fd71d9edb77e6168648a))
* tools are LangChain tools (spec 053) ([cabf44d](https://github.com/pedronastasi/manychat-ai-agent/commit/cabf44d51ac0a1beb5342c99e924e1ce6f9f37a8))


### Specs and Docs

* bring the docs up to specs/053's steps 1 and 2 ([ebb3ada](https://github.com/pedronastasi/manychat-ai-agent/commit/ebb3adad4a2687bb6b77fd3815482ec37f5f2e35))
* describe the turn graph, the stack, channels and tracing in the README ([20ea629](https://github.com/pedronastasi/manychat-ai-agent/commit/20ea629195581f6b3d0da9c2c01259d43243de64))
* describe the turn graph, the stack, channels and tracing in the README ([613737f](https://github.com/pedronastasi/manychat-ai-agent/commit/613737fcd4584b36cad3a2d52fd9c38cde2e7165))
* drop the AI SDK from the docs now that spec 053 has landed ([244be18](https://github.com/pedronastasi/manychat-ai-agent/commit/244be18a9476450e2a29a7ef721285b49a8d47c6))
* let the README hold the stack, the turn graph, channels and configuration (spec 040) ([05b3db4](https://github.com/pedronastasi/manychat-ai-agent/commit/05b3db4850de29321f6c53e7caa6899f4d399cd3))
* say what the runner helper takes now that the fakes are chat models ([1d9aef5](https://github.com/pedronastasi/manychat-ai-agent/commit/1d9aef52c374727f7d841170d4ae5fd6a0057e4b))
* spec 053 is implemented; CLAUDE.md and specs 007 and 016 lose the AI SDK ([3ebb7e3](https://github.com/pedronastasi/manychat-ai-agent/commit/3ebb7e36380455f515739926ab17e371b72b2dab))


### Dependencies

* **deps:** lock file maintenance ([51dfab0](https://github.com/pedronastasi/manychat-ai-agent/commit/51dfab0934f07efa6a871303fc714d494bd8ca41))
* **deps:** lock file maintenance ([a7de01d](https://github.com/pedronastasi/manychat-ai-agent/commit/a7de01d52c1eb52c2cc660d9378bc60825c92476))
* **deps:** update node.js to v26 ([9f8bc2b](https://github.com/pedronastasi/manychat-ai-agent/commit/9f8bc2b4e1b43d7d7271814b820dbdb79ae54764))
* **deps:** update node.js to v26 ([4d0939c](https://github.com/pedronastasi/manychat-ai-agent/commit/4d0939cf8d95acfbcdb48c1af64e3c541763f7c6))

## [0.35.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.34.0...v0.35.0) (2026-11-08)


### Features

* transcribe openai: and ollama: through the openai client (spec 053) ([deca684](https://github.com/pedronastasi/manychat-ai-agent/commit/deca68471725d2a21738ed4c84867652e5c7e4e2))
* transcribe openai: and ollama: through the openai client (spec 053) ([1d9b281](https://github.com/pedronastasi/manychat-ai-agent/commit/1d9b2811c7eee5bfd2a47f24b7f78eefb0816e9e))


### Bug Fixes

* build the judges' and analyst's model on first use, and read the documented Gemini key (spec 053) ([f8bac56](https://github.com/pedronastasi/manychat-ai-agent/commit/f8bac56471a040c25331c9fd89bf403bad21a515))
* **deps:** update patch dependencies ([0c7378f](https://github.com/pedronastasi/manychat-ai-agent/commit/0c7378f4941a154bf65fb52497a55b17cab506f3))
* **deps:** update patch dependencies ([3e3adc5](https://github.com/pedronastasi/manychat-ai-agent/commit/3e3adc5619ad4db82327b0c70a75ad0fcfeef3e6))


### Refactors

* the judges and the analyst call the registry's LangChain model (spec 053) ([a531b3e](https://github.com/pedronastasi/manychat-ai-agent/commit/a531b3e273828e124a085f1ebbbbfa8010232a34))
* the runner builds LangChain messages and its own tool schemas and error text (spec 053) ([d0fd8b5](https://github.com/pedronastasi/manychat-ai-agent/commit/d0fd8b5f72e59357b52929296d0c3beeeeca87a7))


### Specs and Docs

* amend spec 053 to what step 1 does, and point 050 and CLAUDE.md at it ([19ddc83](https://github.com/pedronastasi/manychat-ai-agent/commit/19ddc83b8ed24941c788b1da43fa8b9d5b04f2cd))
* bring the runner's remaining AI SDK imports into specs/053 ([41f1612](https://github.com/pedronastasi/manychat-ai-agent/commit/41f1612a1f9f02f97f199b46243f65a12dffcce6))
* ground ADR-0030 in the Python implementation, not an overstated C7 cost ([fa2fb8d](https://github.com/pedronastasi/manychat-ai-agent/commit/fa2fb8d11b0c64d071032787631ab6a2a8612d07))
* keep Ollama transcription, drop Google's as breaking (specs/053) ([340a700](https://github.com/pedronastasi/manychat-ai-agent/commit/340a70011ef9ac6fb0b38e00cee14801ffc6317c))
* keep the judges' and analyst's parse-failure behaviour in specs/053 ([c9eb4ab](https://github.com/pedronastasi/manychat-ai-agent/commit/c9eb4ab7e1ccb44d5930c56c4510dbd41194b222))
* make openai a direct dependency in specs/053 ([0c75c65](https://github.com/pedronastasi/manychat-ai-agent/commit/0c75c659d29e5f0c0b95ef73747bae0c40b2f722))
* name the registry's remaining AI SDK types in specs/053 ([7782f00](https://github.com/pedronastasi/manychat-ai-agent/commit/7782f001ad3a4b780c9b39e33400747643ed8717))
* specify removing the AI SDK entirely (specs/053, ADR-0030) ([43a66df](https://github.com/pedronastasi/manychat-ai-agent/commit/43a66df3530aafdc2d2b00aef0945a2278bf365e))
* specify removing the AI SDK entirely (specs/053, ADR-0030) ([165a772](https://github.com/pedronastasi/manychat-ai-agent/commit/165a7729bd1501ec2a17f4633bf000897f2705d5))


### Dependencies

* **deps:** update minor dependencies ([6a90146](https://github.com/pedronastasi/manychat-ai-agent/commit/6a90146a0e6fe7f87279a5f3c24a03f515fdc6d9))
* **deps:** update minor dependencies ([a6b4d0e](https://github.com/pedronastasi/manychat-ai-agent/commit/a6b4d0e723bd198ca92e6997099ab3f52176004b))
* **deps:** update pnpm to v12.18.0 ([6a99410](https://github.com/pedronastasi/manychat-ai-agent/commit/6a99410f94c71979e436106a10fb39ea148be4bf))
* **deps:** update pnpm to v12.18.0 ([b05fa5d](https://github.com/pedronastasi/manychat-ai-agent/commit/b05fa5d0f4cc700bc0422fdd5ebcff51c4baec20))

## [0.34.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.33.1...v0.34.0) (2026-11-06)


### Features

* trace turns to LangSmith as shape, never text (spec 052) ([5683601](https://github.com/pedronastasi/manychat-ai-agent/commit/5683601ad54842e3b4e1688ac1138a8ee4e378d1))
* trace turns to LangSmith as shape, never text (spec 052) ([11956a2](https://github.com/pedronastasi/manychat-ai-agent/commit/11956a21d78b635a017caad2caf7318d646491bc))


### Bug Fixes

* bound the shutdown trace send at 5 s (spec 052) ([2503a7d](https://github.com/pedronastasi/manychat-ai-agent/commit/2503a7d4b3df3eae7c433a3d90deeb8d3fbfc700))
* name the project on outcome feedback (spec 052) ([b4f6db6](https://github.com/pedronastasi/manychat-ai-agent/commit/b4f6db69083966c25cce50f321e50908ea1bfc1d))
* refuse LANGCHAIN_FAILED_TRACES_DIR while tracing is on (spec 052) ([5b11f2a](https://github.com/pedronastasi/manychat-ai-agent/commit/5b11f2aad56b0812787e7a9e1186abc70310a916))


### Refactors

* upload traces through the official LangSmith client (spec 052) ([7b72b72](https://github.com/pedronastasi/manychat-ai-agent/commit/7b72b72087e5bf960f40a34b7543e2a89dbf98a5))


### Specs and Docs

* ADR-0028 LangSmith traces the shape of a live turn, never its text ([bd0d947](https://github.com/pedronastasi/manychat-ai-agent/commit/bd0d947e0e4056db60bb43e7ef22ed0e54afcac9))
* ADR-0028 LangSmith traces the shape of a live turn, never its text ([0928993](https://github.com/pedronastasi/manychat-ai-agent/commit/09289930829fb5268f8f5f1fdd0e341b80172646))
* cite the renamed upload section of spec 052 ([818a6d7](https://github.com/pedronastasi/manychat-ai-agent/commit/818a6d7a34669dcebb932b1b0edbaa08c208928e))
* count ADR-0028 in CLAUDE.md's code layout ([2f7b263](https://github.com/pedronastasi/manychat-ai-agent/commit/2f7b263f4cdb0e421e22b02db55ea9ebdd4cfb1f))
* limit ADR-0028 full-text traces to fixture-tenant evals ([fc732b9](https://github.com/pedronastasi/manychat-ai-agent/commit/fc732b95f47ea08b04c4a7e53f8e5f9dfa7075e6))
* record PR 285 in spec 052 ([648a9e6](https://github.com/pedronastasi/manychat-ai-agent/commit/648a9e6720d80705a4c528ffb5ce979f55c7e915))
* spec 052 records the turn's outcome as feedback after the graph ([ce33630](https://github.com/pedronastasi/manychat-ai-agent/commit/ce3363032daadf5b5fe35fab1330d3645c2330c4))
* spec 052 sends one outcome feedback per traced turn ([87c059c](https://github.com/pedronastasi/manychat-ai-agent/commit/87c059c9cc4c5c0a0c9dd6e58b77603aee3ce339))
* spec 052 takes step and tool names from where the graph puts them ([8f66569](https://github.com/pedronastasi/manychat-ai-agent/commit/8f66569bcdce8b3da92d76608fd5dead95cd9f5f))
* spec 052 traces a turn as one root run, rewrite included ([3fb78d0](https://github.com/pedronastasi/manychat-ai-agent/commit/3fb78d0aa4af01b0d5701e267b29d95480b7ac54))
* spec 052 traces carry shape, not text ([e6640af](https://github.com/pedronastasi/manychat-ai-agent/commit/e6640afcb744edab32d9a45837a9799b6f5a630e))
* spec 052 traces carry shape, not text ([b390771](https://github.com/pedronastasi/manychat-ai-agent/commit/b3907715504b320bf541ef986a26f8231e195137))


### Dependencies

* **deps:** update dependency node to v26 ([e2d527b](https://github.com/pedronastasi/manychat-ai-agent/commit/e2d527b418b7247c4959d5c48d6a7a940833c059))
* **deps:** update dependency node to v26 ([ee54ce4](https://github.com/pedronastasi/manychat-ai-agent/commit/ee54ce4ea5b0e313046004de4a79c0322e4d55d1))

## [0.33.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.33.0...v0.33.1) (2026-10-25)


### Bug Fixes

* make the conversation gate's decision match its exit code, and name who disagreed (spec 043) ([a525c92](https://github.com/pedronastasi/manychat-ai-agent/commit/a525c927eacbe93ec9c068b58b9298162589aa24))

## [0.33.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.32.0...v0.33.0) (2026-10-24)


### Features

* judge conversations, bind reviews to runs, and gate on them (spec 043, part 3) ([26eff66](https://github.com/pedronastasi/manychat-ai-agent/commit/26eff668a2baa74b8bda3dc62aa0c0cb0f8efe1c))
* judge conversations, bind reviews to runs, and gate on them (spec 043, part 3) ([de902bc](https://github.com/pedronastasi/manychat-ai-agent/commit/de902bcba82531ff4174c3e8f5030f219096947a))


### Bug Fixes

* rewrite a reply that carries the model's working notes, then hand off ([98dcdff](https://github.com/pedronastasi/manychat-ai-agent/commit/98dcdff1794533ba04df8d5ed5a48c0360c8d434))
* rewrite a reply that carries the model's working notes, then hand off ([b1d7ba3](https://github.com/pedronastasi/manychat-ai-agent/commit/b1d7ba3f6bdb2473d84b54162227f297938670b0))


### Specs and Docs

* list workingNoteMarkers in spec 003's rules.json keys ([5f831ad](https://github.com/pedronastasi/manychat-ai-agent/commit/5f831ad8a4e0e121136bc2cce97d99b6216b2175))
* record PR 273 in spec 043 ([ab66092](https://github.com/pedronastasi/manychat-ai-agent/commit/ab660922537488cc0ce9baa61227053b685d902a))

## [0.32.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.31.0...v0.32.0) (2026-10-24)


### Features

* run silence and media steps and gate on branch coverage (spec 043, part 2) ([235b387](https://github.com/pedronastasi/manychat-ai-agent/commit/235b387738ac6dc320e8dc41a180ff8da79b7655))
* run silence and media steps and gate on branch coverage (spec 043, part 2) ([8395ddb](https://github.com/pedronastasi/manychat-ai-agent/commit/8395ddbe7cd169fec586c1461900a5d6eef4b429))


### Bug Fixes

* hash the tools an inbound turn offers, and report a broken nudge as an error (spec 043) ([fbb2102](https://github.com/pedronastasi/manychat-ai-agent/commit/fbb2102f7f062765f9173fdf5b2b95b74edec246))
* require every behaviour-defining source in the branch manifest (spec 043) ([0f9ac65](https://github.com/pedronastasi/manychat-ai-agent/commit/0f9ac65011375b3a40620140b02e9a46ff19bd21))


### Specs and Docs

* align docs, comments and fixtures with the single runner and conversation evals ([19e41dd](https://github.com/pedronastasi/manychat-ai-agent/commit/19e41dd3e2122e79a1def0252471f315e729f90f))
* align docs, comments and fixtures with the single runner and conversation evals ([437b3af](https://github.com/pedronastasi/manychat-ai-agent/commit/437b3afa3400605704c2899089718ae9fa32dfec))

## [0.31.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.30.0...v0.31.0) (2026-10-24)


### ⚠ BREAKING CHANGES

* AGENT_RUNNER=ai-sdk now stops boot. Unset AGENT_RUNNER. createRunner no longer takes a runner kind, and GenerateTextRunner is gone.

### Features

* remove the AI SDK runner; the turn runs on LangGraphRunner only ([d01e2b4](https://github.com/pedronastasi/manychat-ai-agent/commit/d01e2b45b9d7facd77518455504a006b737051ef))
* run scripted conversations through the production turn path (spec 043, part 1) ([c15e6d9](https://github.com/pedronastasi/manychat-ai-agent/commit/c15e6d93f99265b06b6c373f4f160de0788e2284))
* run scripted conversations through the production turn path (spec 043, part 1) ([cd341a1](https://github.com/pedronastasi/manychat-ai-agent/commit/cd341a1def41594e0fd9e36afe7323a43e399f9c))


### Bug Fixes

* build the conversation eval's runner without a runner kind ([fe5b8b1](https://github.com/pedronastasi/manychat-ai-agent/commit/fe5b8b151bd9aa65170a9a19576aa83737e89bd9))
* count an aborted deferred turn as an execution error, and pass the channel ([8508c55](https://github.com/pedronastasi/manychat-ai-agent/commit/8508c558f5f05a51ffd83d9987152f23f413882b))
* delete recordPromptsInTraces, which only the removed runner read ([87495d3](https://github.com/pedronastasi/manychat-ai-agent/commit/87495d3f6c6a78134c51bf90272e23f176f539e2))


### Specs and Docs

* say the runner-level tests run under the LangChain runner only ([3c09dec](https://github.com/pedronastasi/manychat-ai-agent/commit/3c09deca287906ecc689159027b46236743413c3))
* state spec 050's graph and usage checks for one runner ([f0cddde](https://github.com/pedronastasi/manychat-ai-agent/commit/f0cddde2597ae8524f74c438bbb802336a0f6eb0))

## [0.30.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.29.0...v0.30.0) (2026-10-24)


### Features

* grade eval replies with a calibrated judge (spec 016) ([c2c2624](https://github.com/pedronastasi/manychat-ai-agent/commit/c2c2624f79daa6ce18024c16497f1c32ba89f959))
* grade grounded claims as a fourth rubric dimension (spec 051) ([92e659a](https://github.com/pedronastasi/manychat-ai-agent/commit/92e659ad5412e82db795df244405bd27c9013a7a))
* grade grounded claims as a fourth rubric dimension (spec 051) ([0454c30](https://github.com/pedronastasi/manychat-ai-agent/commit/0454c30c58631b7af09f5cf175a5cce91d4e1786))


### Bug Fixes

* abandon a stalled judge sample after a timeout (spec 016) ([85eccb0](https://github.com/pedronastasi/manychat-ai-agent/commit/85eccb014f71f9f7ffe6723364d3e1203588dd74))
* keep grounded_claims on a turn whose plugin reads were unavailable ([8063f9f](https://github.com/pedronastasi/manychat-ai-agent/commit/8063f9f32a5b765e29f266ef15a09f1ce00f18d5))
* make the invented instalment plan unambiguous in the calibration set (spec 016) ([46f4124](https://github.com/pedronastasi/manychat-ai-agent/commit/46f41244660446e2966aba6ad6f2a4682e678423))


### Specs and Docs

* record PR 264 in spec 016 ([9f9c2e8](https://github.com/pedronastasi/manychat-ai-agent/commit/9f9c2e829c8d61b7c77d24d9e30488d66631645e))
* record PR 266 in spec 051 ([19d761f](https://github.com/pedronastasi/manychat-ai-agent/commit/19d761ff6a91c4ce406cd05bcd81c14f78739834))
* spec 051, grounded claims as a fourth rubric dimension ([54a6cd8](https://github.com/pedronastasi/manychat-ai-agent/commit/54a6cd853c76aa1f98abc16fff7440b8ceaabf94))

## [0.29.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.28.0...v0.29.0) (2026-10-23)


### Features

* answer through LangChain.js and LangGraph.js behind AGENT_RUNNER (spec 050) ([27bd181](https://github.com/pedronastasi/manychat-ai-agent/commit/27bd1815c06a662af1fcda48c950ad9c6e9bed11))
* answer through LangChain.js and LangGraph.js behind AGENT_RUNNER (spec 050) ([2867068](https://github.com/pedronastasi/manychat-ai-agent/commit/286706860d6c0cb022d23d4ebb6444195d08f112))


### Bug Fixes

* answer a tool error with the AI SDK's error text, and go on (spec 050) ([93ed7ce](https://github.com/pedronastasi/manychat-ai-agent/commit/93ed7ce9ae95d70d5f84f226e9a85d1217234207))
* sum usage over the steps that report it, as generateText does (spec 050) ([f28579d](https://github.com/pedronastasi/manychat-ai-agent/commit/f28579da4acdaa14f8c9ef865be886569a80c65f))


### Specs and Docs

* ADR-0025 and ADR-0026, the TypeScript service moves to LangChain.js and LangGraph.js ([d377239](https://github.com/pedronastasi/manychat-ai-agent/commit/d3772391e3ae19823cf2ef148634df1cd45b6e0b))
* ADR-0026 says why ADR-0002 is still the one it amends ([d61b669](https://github.com/pedronastasi/manychat-ai-agent/commit/d61b669cae45d9bf247d26fd6e9cd298ada5e9b9))
* ADR-0026, ADR-0027 and spec 050, the TypeScript service moves to LangChain.js and LangGraph.js ([82fa07e](https://github.com/pedronastasi/manychat-ai-agent/commit/82fa07e057e99abaad1686b782c629acfbc91ec9))
* describe answering WhatsApp, Instagram and Messenger from one deployment ([1793c56](https://github.com/pedronastasi/manychat-ai-agent/commit/1793c569f8c90178535d926a5fd5db856164e157))
* describe answering WhatsApp, Instagram and Messenger from one deployment ([ec9c4df](https://github.com/pedronastasi/manychat-ai-agent/commit/ec9c4df8c2110046a79a65d63f9e9d62c95e2b06))
* drop references to the removed cutover sections (ADR-0025) ([7f44e34](https://github.com/pedronastasi/manychat-ai-agent/commit/7f44e34a83fa9f33b068bd07c7e62a27755b4c5a))
* keep Python as a parallel implementation, not a cutover (ADR-0025, spec 026) ([aa18203](https://github.com/pedronastasi/manychat-ai-agent/commit/aa18203d9c9c6ac7520120f662a87b67fdd5f117))
* keep Python as a parallel implementation, not a cutover (ADR-0025, spec 026) ([c349d12](https://github.com/pedronastasi/manychat-ai-agent/commit/c349d12a0817502ffc8988339bc48826debf82cf))
* point 026's loop numbers at the matched TypeScript tag ([894f516](https://github.com/pedronastasi/manychat-ai-agent/commit/894f51638b16d6b4fa2510fa6e93d1498092472b))
* record PR 263 in spec 050 ([b2cdb31](https://github.com/pedronastasi/manychat-ai-agent/commit/b2cdb31e4878365386ae96e360367f762f3b2fd8))
* say Alembic creates the Python schema in 026's module map ([dd27b6e](https://github.com/pedronastasi/manychat-ai-agent/commit/dd27b6ee94cfb81cfd81b8826e9bf4e4f7ee4435))
* spec 050 names C1 and C4, which its defaults table cites ([7858889](https://github.com/pedronastasi/manychat-ai-agent/commit/7858889394fb3c2048111e0c2d5e4c0a279f9543))
* spec 050, what the TypeScript service keeps on LangChain.js ([44b2103](https://github.com/pedronastasi/manychat-ai-agent/commit/44b2103366243809c7f67c81d1e4c4a2fdf85061))

## [0.28.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.27.0...v0.28.0) (2026-10-22)


### Features

* send each flow through the turn's channel's namespace (spec 049) ([7688a9c](https://github.com/pedronastasi/manychat-ai-agent/commit/7688a9c018bc1109a103b9479851a25323ff393e))
* send each flow through the turn's channel's namespace (spec 049) ([bd862e2](https://github.com/pedronastasi/manychat-ai-agent/commit/bd862e2f70bcb774e70d7ba9c033e5127f4e8770))


### Bug Fixes

* let one event name the same tracking flow on several channels (spec 049) ([6fa255b](https://github.com/pedronastasi/manychat-ai-agent/commit/6fa255bf29c9ce706b1f1446fa71319801fd8a17))


### Specs and Docs

* give every flow and event in the tools.json example a per-channel map ([ec2b238](https://github.com/pedronastasi/manychat-ai-agent/commit/ec2b238d0b11e42f5f013dcba76cd9cdb7d4bb87))
* record PR 258 in spec 049 ([f6569c4](https://github.com/pedronastasi/manychat-ai-agent/commit/f6569c4c8ea3dd9ee6a760a71b031cc49626343a))
* show a per-channel flowNs in the tools.json example ([c1cb360](https://github.com/pedronastasi/manychat-ai-agent/commit/c1cb3607795f6ebaeba60b82e6de1bb9c4efef07))
* specify a flow authored per channel (spec 049) ([772b45c](https://github.com/pedronastasi/manychat-ai-agent/commit/772b45c629fd7295d1bb55db9f922c8456529c68))
* specify a flow authored per channel (spec 049) ([9f88147](https://github.com/pedronastasi/manychat-ai-agent/commit/9f881471b60d595ba71554e9564a7d8f681c446d))

## [0.27.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.26.1...v0.27.0) (2026-10-21)


### Features

* answer an image instead of describing it, and hand off an unrelated one ([f86d9bc](https://github.com/pedronastasi/manychat-ai-agent/commit/f86d9bc1957a16208dd19aed2e143e8031619ffc))
* answer an image instead of describing it, and hand off an unrelated one ([5e72cb4](https://github.com/pedronastasi/manychat-ai-agent/commit/5e72cb4d3596376f48f763fc55146a5b8aff9a1c))
* answer WhatsApp, Instagram and Messenger from one deployment (spec 048) ([563f530](https://github.com/pedronastasi/manychat-ai-agent/commit/563f53053bd8c4cd3a5cbf785d3bdcc06502813c))
* answer WhatsApp, Instagram and Messenger from one deployment (spec 048) ([5af5985](https://github.com/pedronastasi/manychat-ai-agent/commit/5af59857919136f443bbd16c5723b9bfe2c8ad6f))
* read Instagram and Messenger media as WhatsApp media is (spec 048) ([6896ffa](https://github.com/pedronastasi/manychat-ai-agent/commit/6896ffa8b035e8db2d42547567756f1cef9d0c3c))


### Bug Fixes

* count a message written without a channel on every channel's window (spec 048) ([f399e19](https://github.com/pedronastasi/manychat-ai-agent/commit/f399e19dd4d8129d7ae59ad5078e22fb3a365fe0))
* keep a single-channel deployment on MANYCHAT_REPLY_FLOW_NS (spec 048) ([8fbc44a](https://github.com/pedronastasi/manychat-ai-agent/commit/8fbc44ae577c9112dc2e8e9a0cad3d839d010950))
* reserve each channel's reply flow and keep Telegram out of CHANNELS (spec 048) ([fc5b25e](https://github.com/pedronastasi/manychat-ai-agent/commit/fc5b25ec20cae1b9e98cbfd13ae5651bee32630b))


### Refactors

* move the image rules into the operating and format defaults ([0fb6d51](https://github.com/pedronastasi/manychat-ai-agent/commit/0fb6d51ae2e84486931094edc1ef0bba3498a4bb))
* run a nudge through NudgeChecks and the turn's own recorder ([7d2b33e](https://github.com/pedronastasi/manychat-ai-agent/commit/7d2b33ede634e590f6051aed6cd8ed705e2140db))
* run a nudge through NudgeChecks and the turn's own recorder ([4406fab](https://github.com/pedronastasi/manychat-ai-agent/commit/4406fabf35e88ac7dc7d9ff53df406f513d67d46))


### Specs and Docs

* record PR 254 in spec 048 ([f7082bf](https://github.com/pedronastasi/manychat-ai-agent/commit/f7082bfd9ab064a06d01a9c27ddf3f0e9830f8b8))
* record the no-channel window rule in spec 048 ([80f27c0](https://github.com/pedronastasi/manychat-ai-agent/commit/80f27c00fca2b216119f4cfc0f1fba679f1d596a))
* specify one deployment answering every Meta channel (048) ([26172bb](https://github.com/pedronastasi/manychat-ai-agent/commit/26172bbb502a497864a691fe1d5c48b985424a6c))


### Dependencies

* **deps:** lock file maintenance ([a905683](https://github.com/pedronastasi/manychat-ai-agent/commit/a90568320c3b8423c251e8ae4249daea174a568e))
* **deps:** lock file maintenance ([1ae252f](https://github.com/pedronastasi/manychat-ai-agent/commit/1ae252f15f94ba79e23825bc8304cbfa49bf71a7))
* **deps:** lock file maintenance ([b364b44](https://github.com/pedronastasi/manychat-ai-agent/commit/b364b44039fe4ff927118a017a60fa9ff7ebe294))
* **deps:** lock file maintenance ([aaca26c](https://github.com/pedronastasi/manychat-ai-agent/commit/aaca26c04cf9969a4475069c4b6286fe65cc41d7))

## [0.26.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.26.0...v0.26.1) (2026-10-18)


### Refactors

* build a turn's collaborators in TurnScope, not TurnHandler ([12157eb](https://github.com/pedronastasi/manychat-ai-agent/commit/12157eb0f59c1a0af0c0472d760a6ee6f55efea1))
* build a turn's collaborators in TurnScope, not TurnHandler ([556925a](https://github.com/pedronastasi/manychat-ai-agent/commit/556925af52b16ee6b522f50040129d8abe901aa2))
* delegate a contact's turn order to TurnOrder ([0542994](https://github.com/pedronastasi/manychat-ai-agent/commit/0542994617efd499655cd587cc41a9a7386e1309))
* delegate a turn's media half to MediaReader ([c612dd7](https://github.com/pedronastasi/manychat-ai-agent/commit/c612dd79d3e50bcca07d4018729f27849b497d56))
* delegate admitting a turn and its prechecks to their own classes ([2835c78](https://github.com/pedronastasi/manychat-ai-agent/commit/2835c78f8de05c99bb105a22403a5d99918b4e0c))
* delegate finishing a lost race to DeferredSettlement ([a6ba96b](https://github.com/pedronastasi/manychat-ai-agent/commit/a6ba96be0fb995f0e421c9f9f1ff6547bccea6ed))
* delegate inline-or-outbox delivery to ReplyDelivery ([c54f482](https://github.com/pedronastasi/manychat-ai-agent/commit/c54f482105ee73854c90815e21316a80052891a7))
* delegate recording how a turn ended to TurnRecorder ([1c6681c](https://github.com/pedronastasi/manychat-ai-agent/commit/1c6681c2daa2f57e1d43e2f34c86aa66adf3951a))
* delegate the turn handler's jobs to their own classes ([b6c882d](https://github.com/pedronastasi/manychat-ai-agent/commit/b6c882d32e7ecca270aa63e2b991b6b6f0fdfb9a))
* extract reply, race and offering helpers from the turn handler ([0d02b5c](https://github.com/pedronastasi/manychat-ai-agent/commit/0d02b5c62f1238c452d77120242c4bfe7af41edc))
* move TurnHandler into src/turn ([a5a0096](https://github.com/pedronastasi/manychat-ai-agent/commit/a5a0096f26e4727c78152ca56c1142ae150e096a))
* split agent/tools.ts and contracts/config.ts by concern ([cc4a578](https://github.com/pedronastasi/manychat-ai-agent/commit/cc4a578fae28b85d6a3e0d426d1aea7ebf351921))
* split agent/tools.ts into one file per concern and per tool ([5aabb79](https://github.com/pedronastasi/manychat-ai-agent/commit/5aabb79b56957a490d75f491d0dc7994e7238080))
* split contracts/config.ts into one file per configuration surface ([928c81c](https://github.com/pedronastasi/manychat-ai-agent/commit/928c81c579a3c27fd15e13c1953b8692b59ef4c7))


### Specs and Docs

* record who builds the turn's collaborators, and the single path a turn ends on ([c996ccd](https://github.com/pedronastasi/manychat-ai-agent/commit/c996ccd3802bd95f0b84c3ce5ac442f71d8efaf1))

## [0.26.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.25.0...v0.26.0) (2026-10-17)


### Features

* wait for a burst to end before calling the model ([729bfca](https://github.com/pedronastasi/manychat-ai-agent/commit/729bfca32c20ea1d44d6eef2438ab852ec1b9bfb))
* wait for a burst to end before calling the model ([2cd1d91](https://github.com/pedronastasi/manychat-ai-agent/commit/2cd1d915b046b0972b0ca303e34bc3286ac08ebd))


### Bug Fixes

* **deps:** update patch dependencies ([#239](https://github.com/pedronastasi/manychat-ai-agent/issues/239)) ([371bfaf](https://github.com/pedronastasi/manychat-ai-agent/commit/371bfaf4dbb525f23f73f4dfbc3691afd393ccf8))


### Specs and Docs

* record PR 244 in spec 047 ([52fd1bd](https://github.com/pedronastasi/manychat-ai-agent/commit/52fd1bda1af595c7094a05aaa97c82213e84c585))
* specify a burst window before the model (spec 047) ([3351037](https://github.com/pedronastasi/manychat-ai-agent/commit/3351037174ab519bb7a9387c9a878db72e7747d9))


### Dependencies

* **deps:** lock file maintenance ([5c22bf0](https://github.com/pedronastasi/manychat-ai-agent/commit/5c22bf0622de025e5ade1155b9f9dd1ebcbac90c))
* **deps:** lock file maintenance ([ca4b49b](https://github.com/pedronastasi/manychat-ai-agent/commit/ca4b49b3deee81c3951b4aa9ae80d24d73676ad2))
* **deps:** update pnpm to v12.14.0 ([6599f97](https://github.com/pedronastasi/manychat-ai-agent/commit/6599f97b7e27f4b41d1dced8e90c8a188db66c42))
* **deps:** update pnpm to v12.14.0 ([c68b87e](https://github.com/pedronastasi/manychat-ai-agent/commit/c68b87ee8e72786f201b372f037304cb387fa42b))

## [0.25.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.24.1...v0.25.0) (2026-10-16)


### Features

* a silent payment-link flow leaves the link to the reply ([b4d019e](https://github.com/pedronastasi/manychat-ai-agent/commit/b4d019e275fc0073acc82f1361eec0e59a68c163))
* a silent payment-link flow leaves the link to the reply ([11d3929](https://github.com/pedronastasi/manychat-ai-agent/commit/11d3929ae3c4e734d42fab62022dab33ac214e3b))


### Bug Fixes

* an offering's link does not count as one it is a prefix of ([426ade9](https://github.com/pedronastasi/manychat-ai-agent/commit/426ade9850e3e72354697c9961218558ad8b6d05))


### Specs and Docs

* **specs:** a silent payment flow leaves the link to the reply ([4611b15](https://github.com/pedronastasi/manychat-ai-agent/commit/4611b15744f4a81bd3cf6943a2a1f39644d2bb7f))

## [0.24.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.24.0...v0.24.1) (2026-10-16)


### Bug Fixes

* **db:** wait for PGlite to be ready before handing it out ([3668e26](https://github.com/pedronastasi/manychat-ai-agent/commit/3668e262c04acb59aa363dbbba6a141563407113))
* **db:** wait for PGlite to be ready before handing it out ([0497e88](https://github.com/pedronastasi/manychat-ai-agent/commit/0497e880dee8a6a649abdb0fc80c72651f667d6a))
* **deps:** update patch dependencies ([#233](https://github.com/pedronastasi/manychat-ai-agent/issues/233)) ([026886c](https://github.com/pedronastasi/manychat-ai-agent/commit/026886c0f138cc0f145a191ed285127b021c90b1))


### Dependencies

* **deps:** lock file maintenance ([d4d3bb7](https://github.com/pedronastasi/manychat-ai-agent/commit/d4d3bb720d89538eaa47c7ac7c5aa329ec9fca57))
* **deps:** lock file maintenance ([07c9d9e](https://github.com/pedronastasi/manychat-ai-agent/commit/07c9d9e331b04d21570da7952222ac8901b048ad))

## [0.24.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.23.4...v0.24.0) (2026-10-15)


### Features

* answer a burst of bubbles with one reply ([5511716](https://github.com/pedronastasi/manychat-ai-agent/commit/5511716e078142a0689af7c6c88fc3262d668c3a))
* answer a burst of bubbles with one reply ([91034b8](https://github.com/pedronastasi/manychat-ai-agent/commit/91034b8860909f78614c5b41938cee60d6c683c3))
* let a tenant keep the offering open after the offer ([eb1633d](https://github.com/pedronastasi/manychat-ai-agent/commit/eb1633d5cfd34ca6b899ce57319c208fa2c4115a))
* let a tenant keep the offering open after the offer ([6b01e48](https://github.com/pedronastasi/manychat-ai-agent/commit/6b01e48e137c82d20cfa79e3edf41584204cf642))
* let a tenant replace individual system prompt sections (spec 044) ([d68aee2](https://github.com/pedronastasi/manychat-ai-agent/commit/d68aee2e24821563c5fdce6438e3c17740fbf6df))


### Bug Fixes

* claim a place only on a turn that reads the contact's history ([6daa135](https://github.com/pedronastasi/manychat-ai-agent/commit/6daa1353184e6a3cbeafa9fac2292234f0b982ac))
* fold only a turn that reads the contact's history ([1200e0a](https://github.com/pedronastasi/manychat-ai-agent/commit/1200e0a6bd52b134d667e34449adc0308bed9b91))
* never supersede a reply to media ([1e87d5b](https://github.com/pedronastasi/manychat-ai-agent/commit/1e87d5bcd2522dc48fab3bcb4712edb385d18da6))


### Specs and Docs

* record PR 227 in spec 045 ([412d831](https://github.com/pedronastasi/manychat-ai-agent/commit/412d831f74fa69816ce8d0512283fde72b9c6530))


### Dependencies

* **deps:** update dependency @fastify/helmet to v13.2.0 ([8683809](https://github.com/pedronastasi/manychat-ai-agent/commit/8683809f100a4897602a4eda36bb500fd1584672))
* **deps:** update dependency @fastify/helmet to v13.2.0 ([74ea5e6](https://github.com/pedronastasi/manychat-ai-agent/commit/74ea5e66f6658baa509e0845df0f7ca60c4ec876))

## [0.23.4](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.23.3...v0.23.4) (2026-10-14)


### Dependencies

* **deps:** update patch dependencies ([ebdedc0](https://github.com/pedronastasi/manychat-ai-agent/commit/ebdedc0c53a4f097465a364ac1b3422fc4a84a07))

## [0.23.3](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.23.2...v0.23.3) (2026-10-14)


### Bug Fixes

* **deps:** update patch dependencies ([8790819](https://github.com/pedronastasi/manychat-ai-agent/commit/87908192e30abafdf11f02a49692048f1177a10b))
* **deps:** update patch dependencies ([e19e412](https://github.com/pedronastasi/manychat-ai-agent/commit/e19e41258dc91d7187a1cf476f992de10311f7f0))
* price openai:gpt-6-luna at its list price for the budget cap ([76d5f9a](https://github.com/pedronastasi/manychat-ai-agent/commit/76d5f9aca411f528198edfd4cccc1934c6df2a1b))
* price the common chat models of each hosted provider ([f6fd2c7](https://github.com/pedronastasi/manychat-ai-agent/commit/f6fd2c7d740d0f90d354449d2b935394f677641c))
* price the common chat models so the budget cap tracks real spend ([0c3a3ea](https://github.com/pedronastasi/manychat-ai-agent/commit/0c3a3ead45102b8e5f6879ced90fd4d3b76f717e))


### Specs and Docs

* specify tenant overrides for system prompt sections ([4cc2f6e](https://github.com/pedronastasi/manychat-ai-agent/commit/4cc2f6eb26d714cba26afa68374ba50c9156ba09))
* specify tenant overrides for system prompt sections ([6ca8001](https://github.com/pedronastasi/manychat-ai-agent/commit/6ca800150bfbad24c7af76788bbf738b543728f8))


### Dependencies

* **deps:** lock file maintenance ([1190025](https://github.com/pedronastasi/manychat-ai-agent/commit/11900256fc78d9244eabc521f5433cc35a981da0))
* **deps:** lock file maintenance ([cc15348](https://github.com/pedronastasi/manychat-ai-agent/commit/cc15348e34a23fddf8832dddc71229664b32a2e1))
* **deps:** update dependency mermaid to v12.2.0 ([c01cf91](https://github.com/pedronastasi/manychat-ai-agent/commit/c01cf9140f919f36d3df125c7a0a27fbb0001b50))
* **deps:** update dependency mermaid to v12.2.0 ([5b3d363](https://github.com/pedronastasi/manychat-ai-agent/commit/5b3d363a8a804309caa284dcfd1f10b6c27b6a77))
* **deps:** update pnpm to v12.11.2 ([8f565b5](https://github.com/pedronastasi/manychat-ai-agent/commit/8f565b59fbf949ae0de3f2ed81c659d607ea967a))
* **deps:** update pnpm to v12.11.2 ([73dee04](https://github.com/pedronastasi/manychat-ai-agent/commit/73dee04d192aed76279fe17e2f31775bcab8096f))

## [0.23.2](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.23.1...v0.23.2) (2026-10-13)


### Bug Fixes

* **agent:** honor tenant conversation policies and Luna reasoning ([6d16fa0](https://github.com/pedronastasi/manychat-ai-agent/commit/6d16fa078c908ec3c3a96be4ad1019d7cef42589))

## [0.23.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.23.0...v0.23.1) (2026-10-13)


### Bug Fixes

* continue an offering already selected in conversation ([e9d8353](https://github.com/pedronastasi/manychat-ai-agent/commit/e9d8353ce2c1dc134810f9632c09447a46970faf))
* continue an offering already selected in conversation ([d9b6aa4](https://github.com/pedronastasi/manychat-ai-agent/commit/d9b6aa4e5f9812538efcdda44e624bede5ef180f))
* **deps:** update patch dependencies ([#208](https://github.com/pedronastasi/manychat-ai-agent/issues/208)) ([d9ba610](https://github.com/pedronastasi/manychat-ai-agent/commit/d9ba6101326ba47f231a58de295e488c4189fc9a))


### Specs and Docs

* specify complete conversation evals ([d8a0a48](https://github.com/pedronastasi/manychat-ai-agent/commit/d8a0a48fe3a8971424dc53ed83ce7de29204bc09))
* specify complete conversation evals ([81c4f83](https://github.com/pedronastasi/manychat-ai-agent/commit/81c4f83d6ea728ee85d41d19b8e07e3ac3a105f7))

## [0.23.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.22.0...v0.23.0) (2026-10-08)


### Features

* mount plugin channels beside ManyChat's route (spec 038) ([366c646](https://github.com/pedronastasi/manychat-ai-agent/commit/366c646a7223d959603b0f6f5159725d368bf33c))
* mount plugin channels beside ManyChat's route (spec 038) ([e53d5ed](https://github.com/pedronastasi/manychat-ai-agent/commit/e53d5ed9ea667246d4788faa087226049350ab96))


### Specs and Docs

* record PR 206 in spec 038 ([f61a13e](https://github.com/pedronastasi/manychat-ai-agent/commit/f61a13ea2448920db388d842da52bfb7a655a698))

## [0.22.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.21.0...v0.22.0) (2026-10-08)


### Features

* name what is sold an offering and a completed sale a conversion (spec 042) ([7dbb3e1](https://github.com/pedronastasi/manychat-ai-agent/commit/7dbb3e1856a8f91fd933b15aab0e616eefe4276e))
* name what is sold an offering and a completed sale a conversion (spec 042) ([a611d83](https://github.com/pedronastasi/manychat-ai-agent/commit/a611d83a52d079043a2cf221162ce554fd480965))


### Bug Fixes

* **deps:** update patch dependencies ([5359b3e](https://github.com/pedronastasi/manychat-ai-agent/commit/5359b3e8db80024f7c835a49b0bb4f339fd1e7ca))
* **deps:** update patch dependencies ([9fc0cd3](https://github.com/pedronastasi/manychat-ai-agent/commit/9fc0cd3ab8438a7afa3e36b3354277bd5d260cbc))


### Specs and Docs

* call insights:report a conversion rate in CLAUDE.md (spec 042) ([5708b48](https://github.com/pedronastasi/manychat-ai-agent/commit/5708b487c5b4dde549aae4044bb0598c73b71068))
* record PR 205 in spec 042 ([bdb177d](https://github.com/pedronastasi/manychat-ai-agent/commit/bdb177d4aa7f75b63f32162ef4773f3caae90cb2))


### Dependencies

* **deps:** lock file maintenance ([a9e3814](https://github.com/pedronastasi/manychat-ai-agent/commit/a9e3814a9ca7b6395b6e627a57863df6600e4ba7))
* **deps:** lock file maintenance ([640edf9](https://github.com/pedronastasi/manychat-ai-agent/commit/640edf9c4d9a71185f01ca6dc8c02d957c4eab79))
* **deps:** update pnpm to v12.10.1 ([989773d](https://github.com/pedronastasi/manychat-ai-agent/commit/989773dde745f098c0782764030a480aa69d16ed))
* **deps:** update pnpm to v12.10.1 ([4d7c744](https://github.com/pedronastasi/manychat-ai-agent/commit/4d7c7444c42ff3d0042d665b44959dc422101728))

## [0.21.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.20.0...v0.21.0) (2026-10-07)


### Features

* start a plugin from the agent's own example with agent plugin new (spec 041) ([6aae801](https://github.com/pedronastasi/manychat-ai-agent/commit/6aae8019080718c497f7d031b5cd3d8efe349809))


### Bug Fixes

* write the plugin templates in words no vertical owns (spec 041, 042) ([697b961](https://github.com/pedronastasi/manychat-ai-agent/commit/697b9618171e3e8fb6be23818e4833c73db1449e))


### Specs and Docs

* name agent plugin new as 033 V4's one exception (spec 041) ([516294a](https://github.com/pedronastasi/manychat-ai-agent/commit/516294a5acc98b0690a315d52d36f7da2445b56d))

## [0.20.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.19.1...v0.20.0) (2026-10-07)


### Features

* let a plugin read data the model answers from (spec 039) ([190c43a](https://github.com/pedronastasi/manychat-ai-agent/commit/190c43adec2aca7f499ed737c8c60bd93a36a274))


### Bug Fixes

* keep a turn's read record when its model call fails (spec 039) ([11b8cc2](https://github.com/pedronastasi/manychat-ai-agent/commit/11b8cc2d44d4a138239ba14542d7af2f0969acb7))
* read nothing on a turn already abandoned (spec 039) ([0ae0151](https://github.com/pedronastasi/manychat-ai-agent/commit/0ae0151c9c7161fdd337c760f0e425c1509a18e9))


### Specs and Docs

* have spec 042's upgrade find tenant eval suites without EVAL_DIR ([660428f](https://github.com/pedronastasi/manychat-ai-agent/commit/660428f4973bd128182d23b6736f3e010bc8ee73))
* leave learning-from-outcomes.md as it was ([06a8a58](https://github.com/pedronastasi/manychat-ai-agent/commit/06a8a5844c393469f35afa7e68f31d0390ff9f2a))
* list every spec 042 amends, and migrate eval case keys ([0ebfe99](https://github.com/pedronastasi/manychat-ai-agent/commit/0ebfe99cace2daee9ed179c69defc8001bba00cc))
* name the learning tables and the mock's schedule answer in spec 042 ([15ed5cf](https://github.com/pedronastasi/manychat-ai-agent/commit/15ed5cf061e9d83ced70ab9693785b0c68b45a64))
* record PR 195 in spec 040 ([139d20d](https://github.com/pedronastasi/manychat-ai-agent/commit/139d20d0fdce45e4264f3a20d832861b7fcf5cf9))
* record that built-in tools are not plugins (ADR-0022) ([666cd36](https://github.com/pedronastasi/manychat-ai-agent/commit/666cd3630c0d4b87b23a2ed0176af257244b7d61))
* record that built-in tools are not plugins (ADR-0022) ([5ae8aac](https://github.com/pedronastasi/manychat-ai-agent/commit/5ae8aacc8587bb86899e4a51240cdef7b59ad144))
* refuse an invalid derived tool name and extend the C9 check in spec 040 ([0a32aab](https://github.com/pedronastasi/manychat-ai-agent/commit/0a32aab1f8783c8d5279fb989203172afca9f48a))
* restore the funnel's config link and point the ADR skill at the new table ([b7961ad](https://github.com/pedronastasi/manychat-ai-agent/commit/b7961adb5595d67f112ec4025b0726657538abd7))
* say where ADR-0022's reserved built-in names come from ([478b7ef](https://github.com/pedronastasi/manychat-ai-agent/commit/478b7ef83e17e00d8c2bcbc92a9afafab416e5b0))
* specify agent plugin new, which starts a plugin from the agent's example ([487baef](https://github.com/pedronastasi/manychat-ai-agent/commit/487baef2555313d5ad0f80db2ac50cd0b57de0c9))
* specify agent plugin new, which starts a plugin from the agent's example ([476c23c](https://github.com/pedronastasi/manychat-ai-agent/commit/476c23cc904b1b8a21170e4ac139d42fd8df5dcc))
* specify spec 042, the sales layer sells offerings, not courses ([83cb006](https://github.com/pedronastasi/manychat-ai-agent/commit/83cb006a41feba53f072f5ad021789266a2e40bf))
* specify spec 042, the sales layer sells offerings, not courses ([4446a6d](https://github.com/pedronastasi/manychat-ai-agent/commit/4446a6d85a602b30619c9524465077f27b953d73))
* specify the README as a landing page (spec 040) ([bd16a36](https://github.com/pedronastasi/manychat-ai-agent/commit/bd16a3623ddee199c72d69250cccec8120e66212))
* split the README into a landing page and four guides ([02beda6](https://github.com/pedronastasi/manychat-ai-agent/commit/02beda65af96c0f78abf0884b311bcd60ec113e8))
* split the README into a landing page and four guides ([b09719e](https://github.com/pedronastasi/manychat-ai-agent/commit/b09719e4f3c5726015c0283dd2244ee52d68ba28))

## [0.19.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.19.0...v0.19.1) (2026-10-07)


### Specs and Docs

* keep 036's staged-tool prompt lines off read-only plugins (specs/039) ([6daba55](https://github.com/pedronastasi/manychat-ai-agent/commit/6daba552a35df951c855c4584e7fd9ebf90b60a7))
* say a query loses identifier shapes, not names (specs/039) ([5ab18c2](https://github.com/pedronastasi/manychat-ai-agent/commit/5ab18c2ec371fe174be5f3586d91b3efe553035e))
* settle list overflow and record what 039 changes in 036 ([a09c8cb](https://github.com/pedronastasi/manychat-ai-agent/commit/a09c8cbe661cc8690469f7976e1fe10442fb836c))
* specify plugin read tools that return declared, fenced data (specs/039) ([cb4dd35](https://github.com/pedronastasi/manychat-ai-agent/commit/cb4dd35c18e3e39f7bbc0eb0fad93b5341eed29c))
* specify plugin read tools that return declared, fenced data (specs/039) ([70fe5b6](https://github.com/pedronastasi/manychat-ai-agent/commit/70fe5b661092312f61654a755dbe40d1410c6ea3))


### Dependencies

* **deps:** lock file maintenance ([7060477](https://github.com/pedronastasi/manychat-ai-agent/commit/70604779de848284a8e419a5d681e7386546177f))
* **deps:** lock file maintenance ([c2e4e02](https://github.com/pedronastasi/manychat-ai-agent/commit/c2e4e0218abb2c25d173a47900cc15a5e18e9e76))

## [0.19.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.18.1...v0.19.0) (2026-10-07)


### Features

* learn selling tactics from paid outcomes, behind human approval (spec 031) ([9a35ce0](https://github.com/pedronastasi/manychat-ai-agent/commit/9a35ce0ad221974595d1dec59cd78a33b2d07bfd))


### Bug Fixes

* record no playbook version on a fallback reply, and let a stop end a learning run ([1dadf7d](https://github.com/pedronastasi/manychat-ai-agent/commit/1dadf7d235da2ce4f6e7c1b6e741306fc67fcf8e))
* say that a stopped learning run forfeits its week, and warn when one does ([af1935e](https://github.com/pedronastasi/manychat-ai-agent/commit/af1935ec35031d3a34dd8f50ba459473d56cacba))
* say why a learning run failed, in the server's log and in the terminal of a CLI run ([0ea3783](https://github.com/pedronastasi/manychat-ai-agent/commit/0ea37839266ff87b309eeb04c75ed2f1983b163f))


### Specs and Docs

* a guide to learning from outcomes: how it works, setting it up, and the weekly routine ([5c9d42f](https://github.com/pedronastasi/manychat-ai-agent/commit/5c9d42fd68944d5818cec54dc43d75cb42245616))
* record PR 187 in spec 031 ([79f17c0](https://github.com/pedronastasi/manychat-ai-agent/commit/79f17c042d26ca7bb32934d00e95db4704a8c86f))

## [0.18.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.18.0...v0.18.1) (2026-10-07)


### Specs and Docs

* add a getting-started guide for npm create, and point to it from the top of the README ([893e8da](https://github.com/pedronastasi/manychat-ai-agent/commit/893e8dac5a668d6e20ae2439822894a4c3aaa71d))
* derive a top bar, collapse the long sidebar groups, and fix badge and heading styling on the site ([2faca35](https://github.com/pedronastasi/manychat-ai-agent/commit/2faca35920a98ecbe7e8d3e4ec1e5a45372068b5))
* derive nav bar from sections, collapse long groups, add getting-started guide ([31a3fde](https://github.com/pedronastasi/manychat-ai-agent/commit/31a3fde37dcee03b7847f21523114335623bc036))

## [0.18.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.17.1...v0.18.0) (2026-10-06)


### Features

* finish plugin tools, and move plugin channels to spec 038 (spec 036) ([712c860](https://github.com/pedronastasi/manychat-ai-agent/commit/712c8603a291da1b0af3a980d30d2b0958e84d7d))
* finish plugin tools, and move plugin channels to spec 038 (spec 036) ([1908609](https://github.com/pedronastasi/manychat-ai-agent/commit/190860916fffaea797571226647672a2a2b5751d))


### Specs and Docs

* record PR 182 in spec 036 ([2ab0918](https://github.com/pedronastasi/manychat-ai-agent/commit/2ab0918a8bd5beadcf2498ac1065e8b042a9a819))

## [0.17.1](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.17.0...v0.17.1) (2026-10-06)


### Bug Fixes

* **deps:** update dependency @ai-sdk/provider to v4.0.22 ([#140](https://github.com/pedronastasi/manychat-ai-agent/issues/140)) ([1177517](https://github.com/pedronastasi/manychat-ai-agent/commit/1177517f781c981497de4d41e279e01640e8c55d))


### Dependencies

* **deps:** lock file maintenance ([0ae62c4](https://github.com/pedronastasi/manychat-ai-agent/commit/0ae62c4defdfdae998ca99abe4b6364c65d01868))
* **deps:** lock file maintenance ([d178897](https://github.com/pedronastasi/manychat-ai-agent/commit/d1788977ffd898eef4c81735350b2638b8f10de2))
* **deps:** update github actions ([0241f86](https://github.com/pedronastasi/manychat-ai-agent/commit/0241f8608927e81e9339ad45cd2101a6ed6cac5e))
* **deps:** update github actions (major) ([e26d157](https://github.com/pedronastasi/manychat-ai-agent/commit/e26d1576abb97747686e244504c1a3fd1c0cc38d))

## [0.17.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.16.0...v0.17.0) (2026-10-06)


### Features

* pace replies to one contact, and run their turns one at a time (spec 037) ([6896cae](https://github.com/pedronastasi/manychat-ai-agent/commit/6896caee216985fb375593bdb58524bce8845053))


### Bug Fixes

* give a turn's place back when the contact read fails ([f85f57f](https://github.com/pedronastasi/manychat-ai-agent/commit/f85f57f8c178e4d1d82d7cc2256d4795d4ac50fd))
* hand a waiting turn that fails to a person through the outbox ([db70c0b](https://github.com/pedronastasi/manychat-ai-agent/commit/db70c0b194b77901500b1c89f3e6c232fbd8bccc))
* hand any silent turn that cannot settle to a person ([80f5e3e](https://github.com/pedronastasi/manychat-ai-agent/commit/80f5e3efb74e14ee3df68c1c4044bdbe05320247))
* keep a retried reply ahead of the contact's later ones ([6fffa25](https://github.com/pedronastasi/manychat-ai-agent/commit/6fffa2546d80791fdf7252f40102dba830875556))
* move a contact's later replies back with a retried one ([f6acfa2](https://github.com/pedronastasi/manychat-ai-agent/commit/f6acfa2c249743f1e4890b8dbf010182f06ff6c2))
* take a turn's place in its contact's order on arrival ([6a9a309](https://github.com/pedronastasi/manychat-ai-agent/commit/6a9a3096e1f38817e194f6b5fa4c04fb7d42d7b8))

## [0.16.0](https://github.com/pedronastasi/manychat-ai-agent/compare/v0.15.3...v0.16.0) (2026-10-06)


### Miscellaneous Chores

* **manychat-ai-agent:** Synchronize manychat-ai-agent versions

## [0.15.3](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.15.2...manychat-ai-agent-v0.15.3) (2026-10-06)


### Specs and Docs

* mark spec 033 implemented now the deployment fork has moved ([0c39980](https://github.com/pedronastasi/manychat-ai-agent/commit/0c399808effab470bf85ee38b98d8dd5fda8943c))
* mark spec 033 implemented now the deployment fork has moved ([adecfe3](https://github.com/pedronastasi/manychat-ai-agent/commit/adecfe3508ff9b707b499f8e6d02ca4e7faf3ad1))
* record what spec 033's release-image check accepted ([845332d](https://github.com/pedronastasi/manychat-ai-agent/commit/845332dc7cef98a5634ab69864ad4fba1c5433d5))

## [0.15.2](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.15.1...manychat-ai-agent-v0.15.2) (2026-10-05)


### Bug Fixes

* name the repository in package.json so npm accepts the provenance ([6c472c4](https://github.com/pedronastasi/manychat-ai-agent/commit/6c472c470d07a84741161129465401eefe5072fd))
* name the repository in package.json so npm accepts the provenance ([8c4f7bc](https://github.com/pedronastasi/manychat-ai-agent/commit/8c4f7bcbd4fe7d0e4df2c986807d53d2afeb4b48))

## [0.15.1](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.15.0...manychat-ai-agent-v0.15.1) (2026-10-05)


### Dependencies

* **deps:** update pnpm to v12.9.1 ([2cd8fa8](https://github.com/pedronastasi/manychat-ai-agent/commit/2cd8fa8a3aa4510e619dc951ef0d05c833551db0))

## [0.15.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.14.0...manychat-ai-agent-v0.15.0) (2026-10-05)


### Features

* publish the agent as a package with a CLI and declared exports (spec 033) ([5666764](https://github.com/pedronastasi/manychat-ai-agent/commit/5666764fdb4bea8b8c173cd01bb911162c4e9432))
* publish the agent as a package with a CLI and declared exports (spec 033) ([bf0f704](https://github.com/pedronastasi/manychat-ai-agent/commit/bf0f704a484a14d150a2f68e5b041789a9c12a07))
* withhold the sale until the contact is a prospect (spec 034) ([7e48e7d](https://github.com/pedronastasi/manychat-ai-agent/commit/7e48e7d6ff00dd3b0f6353daa9e500749e2e9ee1))
* withhold the sale until the contact is a prospect (spec 034) ([1bd15f0](https://github.com/pedronastasi/manychat-ai-agent/commit/1bd15f0fc8e769ee47e84ce28716916cf4737d60))


### Bug Fixes

* load the tenant's .env in the agent CLI, and align the guide with spec 033 ([9eccff5](https://github.com/pedronastasi/manychat-ai-agent/commit/9eccff5e0ca1648251f3aa5f53bbefcc2625e1d7))
* make the installed package boot, redact and publish as spec 033 says ([90fb886](https://github.com/pedronastasi/manychat-ai-agent/commit/90fb8866110f6bf474d575ebe66b5988b5fec89e))
* stop the reply after the opening flow greeting and asking again (spec 032) ([bd0098d](https://github.com/pedronastasi/manychat-ai-agent/commit/bd0098d6c7a60ccbd8b79d8f442f329697aebde1))
* stop the reply after the opening flow greeting and asking again (spec 032) ([705ad16](https://github.com/pedronastasi/manychat-ai-agent/commit/705ad16545e03f62ce6ea0d86cafd3b9e92c307f))


### Specs and Docs

* guide the move from a deployment fork to a tenant project ([9e72917](https://github.com/pedronastasi/manychat-ai-agent/commit/9e72917ba7d49e5e5888a04b2986da25a876b1f2))
* judge spec 033's fork move by copied content, not shared file names ([a5d110f](https://github.com/pedronastasi/manychat-ai-agent/commit/a5d110f7ace770da50d7429f0446a044d84b3260))
* let the fork keep its own housekeeping files in spec 033's move criteria ([5844aed](https://github.com/pedronastasi/manychat-ai-agent/commit/5844aedc691ec36df7f6592c2f68a93054086da2))
* point spec 034 at the prompt's rule 8 and at what the evals can see ([79fe8f4](https://github.com/pedronastasi/manychat-ai-agent/commit/79fe8f43bc4d92618e5d8313c261638d11f97a2c))
* record PR 166 in spec 033 ([2163243](https://github.com/pedronastasi/manychat-ai-agent/commit/216324311d54b4f000f43fc4e30932aced672d92))
* record PR 167 in spec 034 ([dd6e6d9](https://github.com/pedronastasi/manychat-ai-agent/commit/dd6e6d99ce000147304e58e6dde282b3c55e7a29))
* rewrap spec 034's eval item ([ce6b064](https://github.com/pedronastasi/manychat-ai-agent/commit/ce6b0646843009bcbd8267e3d48f77f1818efc92))
* scope the release-only permission check to packages: write (spec 033) ([c37dadb](https://github.com/pedronastasi/manychat-ai-agent/commit/c37dadb1080dc0fc46fa9a231deda369b19c3f6e))
* settle the opening's timing and the advert signal in spec 034 ([6b1e76e](https://github.com/pedronastasi/manychat-ai-agent/commit/6b1e76eb5eda05d63982a2438b697682a550834e))
* specify intent before the sale (spec 034) ([0f2bb69](https://github.com/pedronastasi/manychat-ai-agent/commit/0f2bb69342faf04c3a9edd742035ea361066d380))
* specify tenant projects that depend on the agent, not fork it (spec 033) ([e375f54](https://github.com/pedronastasi/manychat-ai-agent/commit/e375f5418f3785d7bed9dcb83c200408fee04ef4))
* split spec 033 into the package, the scaffolder (035) and plugins (036) ([e910e11](https://github.com/pedronastasi/manychat-ai-agent/commit/e910e113183977891628d0ecff9d69dfb8ba7dbd))
* split spec 033 into the package, the scaffolder (035) and plugins (036) ([39258be](https://github.com/pedronastasi/manychat-ai-agent/commit/39258bee4ed6bd15ef4c3830057a35fdc39996d4))

## [0.14.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.13.1...manychat-ai-agent-v0.14.0) (2026-10-04)


### Features

* open with the server's flow and check readiness before the link (spec 032) ([f7b947e](https://github.com/pedronastasi/manychat-ai-agent/commit/f7b947eb6e270c3a79be1fbc31ce27c80a5ce593))
* open with the server's flow and check readiness before the link (spec 032) ([bec2650](https://github.com/pedronastasi/manychat-ai-agent/commit/bec26501574cc5bb0bd8704a478d0f011efe00de))


### Bug Fixes

* count a payment link at link_sent before it waits for the opening (spec 032) ([138dc9d](https://github.com/pedronastasi/manychat-ai-agent/commit/138dc9d15855780336f944da563e064c77d75017))
* record contactAsked only when it opened the payment gate (spec 032) ([456c2a4](https://github.com/pedronastasi/manychat-ai-agent/commit/456c2a4fa984c9ed9a51f4b63debad1649443a2d))
* say flowDropped when a stage-tied flow is over the cap (spec 032) ([219eedf](https://github.com/pedronastasi/manychat-ai-agent/commit/219eedf1befcaa4e4d1b6027404d3b007283d211))
* send the opening before any flow, and record it without tools (spec 032) ([96aa775](https://github.com/pedronastasi/manychat-ai-agent/commit/96aa77573d0e34210aaae146b2c9e45a83d00140))


### Specs and Docs

* record PR 157 in spec 032 ([43d429c](https://github.com/pedronastasi/manychat-ai-agent/commit/43d429ca0867a06ddbdea8e5921d46801b9b4bd2))
* specify relationship before the sale (spec 032) ([227049c](https://github.com/pedronastasi/manychat-ai-agent/commit/227049c50f0c36a4307d10f722081784b6911d9a))

## [0.13.1](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.13.0...manychat-ai-agent-v0.13.1) (2026-10-04)


### Specs and Docs

* describe the separate docs job in CLAUDE.md and spec 011 ([dbde7a3](https://github.com/pedronastasi/manychat-ai-agent/commit/dbde7a33f2bcd1fa6983ba7a7762809fb53d9d9f))
* give spec 031's analyst its own cap and name the eval baseline ([9e8dcf7](https://github.com/pedronastasi/manychat-ai-agent/commit/9e8dcf7d02502b671bdba34abdf62aa0f44cc8ae))
* spec 031 and ADR-0020, learning from paid outcomes ([fda1994](https://github.com/pedronastasi/manychat-ai-agent/commit/fda1994e136f531352e7a1ae9f8e26af91612b37))
* spec 031 and ADR-0020, learning from paid outcomes ([5e3cd3d](https://github.com/pedronastasi/manychat-ai-agent/commit/5e3cd3d943e1a34bc194657b8534cf3c836d1c9b))

## [0.13.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.12.1...manychat-ai-agent-v0.13.0) (2026-10-03)


### Features

* fire a conversion event when the funnel stage advances (spec 027) ([4450489](https://github.com/pedronastasi/manychat-ai-agent/commit/445048971a7ff3d5c79ebe28918f8cdaf827647a))
* fire a conversion event when the funnel stage advances (spec 027) ([ad43756](https://github.com/pedronastasi/manychat-ai-agent/commit/ad4375623cab53b3b334b72a476c5ec9eccbfe43))
* hold a reply until the flow it follows has played (spec 030) ([a9f5f39](https://github.com/pedronastasi/manychat-ai-agent/commit/a9f5f394c689ea36ece03f5be9988d2c00449e33))
* hold a reply until the flow it follows has played (spec 030) ([ae99cf0](https://github.com/pedronastasi/manychat-ai-agent/commit/ae99cf0d81f6a2c7740338f2754365891d2faf8b))
* sell several catalog courses through one funnel (spec 028) ([125824d](https://github.com/pedronastasi/manychat-ai-agent/commit/125824d962628bb054f162290ed251464e7ca085))
* sell several catalog courses through one funnel (spec 028) ([96e13e9](https://github.com/pedronastasi/manychat-ai-agent/commit/96e13e99cd527a1ceae500130bfeb455d52fb59e))
* send a flow when the model calls it, so the reply follows it (spec 029) ([e27f210](https://github.com/pedronastasi/manychat-ai-agent/commit/e27f210e1483e0eec372093f4e90b85cb0615f44))
* send a flow when the model calls it, so the reply follows it (spec 029) ([2acac50](https://github.com/pedronastasi/manychat-ai-agent/commit/2acac50e0b3982c92d0fef6ab318afcf53c49ca9))
* send a turn's closing question after the flow it sends (spec 029) ([f7956ef](https://github.com/pedronastasi/manychat-ai-agent/commit/f7956efe3bc9c9c5858056c2ba2e5767e1faf316))


### Bug Fixes

* a payment link sent mid-turn takes the turn's stage writes with it (spec 029) ([bfa90c7](https://github.com/pedronastasi/manychat-ai-agent/commit/bfa90c74e5780c55a0d7e7556180f25c33dcba79))
* a repeat send_flow waits for the first request's outcome (spec 029) ([0840e34](https://github.com/pedronastasi/manychat-ai-agent/commit/0840e3406ae02c31cee9efc503e9ddda350081e6))
* count a payment link in flight at link_sent for same-step writes (spec 029) ([d2f608f](https://github.com/pedronastasi/manychat-ai-agent/commit/d2f608f15071fccda5935af27331577553bcdf28))
* record a flow sent before a deferred call fails (spec 029) ([e8e2a37](https://github.com/pedronastasi/manychat-ai-agent/commit/e8e2a37cd992a58e755482f18e07708bf7af03eb))
* say why send_flow has nothing to offer a placed contact (spec 028) ([90204a0](https://github.com/pedronastasi/manychat-ai-agent/commit/90204a0e64b64928a0750ae6a07fdc1142bebe9b))
* store only a bound request's course, and ignore a retired one (spec 028) ([b589c52](https://github.com/pedronastasi/manychat-ai-agent/commit/b589c521c9acb61b40902c8d635d7bf56a86a8ec))
* wait for an in-flight flow request before recording an aborted turn (spec 029) ([f808514](https://github.com/pedronastasi/manychat-ai-agent/commit/f8085145b1da5f6e270f0ab86069f8f3e38f2d41))


### Specs and Docs

* bring README, CLAUDE.md, config guide and specs in line with spec 029 ([4a1e006](https://github.com/pedronastasi/manychat-ai-agent/commit/4a1e0060710bb1ec360ab67f20ae82942157edb4))
* note in spec 030 that a contact writing during a held reply can be answered first ([ef50875](https://github.com/pedronastasi/manychat-ai-agent/commit/ef50875f172d66c02e78b22ec425383cab1571b1))
* record PR 150 in spec 027 ([5d2fa49](https://github.com/pedronastasi/manychat-ai-agent/commit/5d2fa495c72797b7f97645f62065acb7be672707))
* record PR 151 in spec 028 ([92d3fe5](https://github.com/pedronastasi/manychat-ai-agent/commit/92d3fe5883ea75a1195b238a646ba2c9ae802aae))
* record PR 152 in spec 029 ([211b54d](https://github.com/pedronastasi/manychat-ai-agent/commit/211b54d384b8892f9cb19139375d3a11ac289edb))
* record PR 153 in spec 030 ([f2910c3](https://github.com/pedronastasi/manychat-ai-agent/commit/f2910c31c9216bbd48d088299ccc805a69f39f38))
* specify funnel conversion events and multi-course funnels (specs 027, 028) ([56a5d12](https://github.com/pedronastasi/manychat-ai-agent/commit/56a5d1226a9c63ff71b12055eac505f8ae31eadb))

## [0.12.1](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.12.0...manychat-ai-agent-v0.12.1) (2026-10-03)


### Dependencies

* **deps:** lock file maintenance ([041d33b](https://github.com/pedronastasi/manychat-ai-agent/commit/041d33b908c43ce1c0113ecf1acfaec9cb7dd4ef))
* **deps:** lock file maintenance ([0c72bd4](https://github.com/pedronastasi/manychat-ai-agent/commit/0c72bd4666dc8a6f2657972b60cb931da80a7a60))

## [0.12.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.11.0...manychat-ai-agent-v0.12.0) (2026-10-03)


### Features

* add contact read and note-writing tools (specs/024) ([b69b74d](https://github.com/pedronastasi/manychat-ai-agent/commit/b69b74dd45d2590df3d1b260bbf73bee432887a6))
* follow up once on a quiet lead inside the 24-hour window (spec 025) ([d753440](https://github.com/pedronastasi/manychat-ai-agent/commit/d753440fcf3f333a998f18d13bc832ebbcae0764))
* follow up once on a quiet lead inside the 24-hour window (spec 025) ([fbb30e9](https://github.com/pedronastasi/manychat-ai-agent/commit/fbb30e9fafa6552ca3da5af95a7d290c58791dad))
* let the agent read its contact and write bounded notes (spec 024) ([8b1980f](https://github.com/pedronastasi/manychat-ai-agent/commit/8b1980fd34af010a045cdc9edc0a01afc43c18f3))


### Specs and Docs

* describe contact reads and notes in the README (spec 024) ([b39729e](https://github.com/pedronastasi/manychat-ai-agent/commit/b39729e19b110d6b21ed7b586f87df0c650d7baa))
* explain how follow-ups work, how to configure and audit them (spec 025) ([1a0004a](https://github.com/pedronastasi/manychat-ai-agent/commit/1a0004ad6dd7f580573fa5a89b55bebdb58948df))
* explain how the sales funnel of spec 023 works ([ca1b0a0](https://github.com/pedronastasi/manychat-ai-agent/commit/ca1b0a04dc68ecb80032244303ec14fca61fc682))
* explain how the sales funnel of spec 023 works ([0ff63b7](https://github.com/pedronastasi/manychat-ai-agent/commit/0ff63b70cf2de0cc8d8766e6da9d8fa1adbcacca))
* record PR 143 in spec 025 ([565b9d4](https://github.com/pedronastasi/manychat-ai-agent/commit/565b9d40816ab6c20a13b2a02d053c994932524d))
* record PR 144 in spec 024 ([ab824d6](https://github.com/pedronastasi/manychat-ai-agent/commit/ab824d66b9c6dcb9a4dffd7f26be78f3173e323b))

## [0.11.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.10.0...manychat-ai-agent-v0.11.0) (2026-10-02)


### Features

* replace verbatim repetition with the tenant's closer (spec 013) ([616ebc9](https://github.com/pedronastasi/manychat-ai-agent/commit/616ebc90d6807fe85f876305d35b777402695335))
* replace verbatim repetition with the tenant's closer (spec 013) ([a547ca5](https://github.com/pedronastasi/manychat-ai-agent/commit/a547ca5f85ee963f906b1192ca7cdf0fe9ffbcbc))
* send ManyChat API calls through manychat-sdk (spec 022) ([b4b2f79](https://github.com/pedronastasi/manychat-ai-agent/commit/b4b2f797718363db0de4d85226d9a582935b7a45))
* send ManyChat API calls through manychat-sdk (spec 022) ([f70272e](https://github.com/pedronastasi/manychat-ai-agent/commit/f70272ebae236099718ad00f3bcd585c2253e12c))
* take a lead from first reply to the payment link (spec 023) ([69c8d27](https://github.com/pedronastasi/manychat-ai-agent/commit/69c8d2700656344b182effc3f22184b4b342eb51))
* take a lead from first reply to the payment link (spec 023) ([0553b79](https://github.com/pedronastasi/manychat-ai-agent/commit/0553b795057fd16436711e1a788a8d59b14aa661))


### Bug Fixes

* handle ManyChatResponseError in token-write logging (PR [#133](https://github.com/pedronastasi/manychat-ai-agent/issues/133) review) ([899c5af](https://github.com/pedronastasi/manychat-ai-agent/commit/899c5afb110ece876cd6477130f1b6741cbdf58b))
* re-export ManyChatResponseError and handle it in describeWriteError ([37802cd](https://github.com/pedronastasi/manychat-ai-agent/commit/37802cdc90ee169759c31be5c4d72ebd97c303e6))
* read the mock's payment options from the catalog heading only ([0663c60](https://github.com/pedronastasi/manychat-ai-agent/commit/0663c608a1c9265dd9ce5aca7e6e3bceff6628f4))


### Specs and Docs

* bring config/README.md and spec 003 up to date ([7113618](https://github.com/pedronastasi/manychat-ai-agent/commit/7113618a942fc36bdc6389aac8c6cb705d267cbb))
* bring config/README.md and spec 003 up to date ([4855030](https://github.com/pedronastasi/manychat-ai-agent/commit/4855030159e484f467e8fbf484097f81f7900a74))
* count spec 013 in spec 026's parity target ([4436abc](https://github.com/pedronastasi/manychat-ai-agent/commit/4436abc3a2a313ef693f8d7cd6d8828d3a863ebc))
* decide and specify the Python port (ADR-0018, spec 026) ([c59e3a5](https://github.com/pedronastasi/manychat-ai-agent/commit/c59e3a55638f9c308d870b8524c00781e57ea779))
* decide and specify the Python port (ADR-0018, spec 026) ([3fbeb10](https://github.com/pedronastasi/manychat-ai-agent/commit/3fbeb10ad5407386aa3cf1491d0f4d2f5f0d0ca2))
* declare nudge.humanActiveTag in spec 025 ([e192ef7](https://github.com/pedronastasi/manychat-ai-agent/commit/e192ef7e69c288676906935d627a0e066edb7120))
* fix remaining domain-specific references in specs and doc comments ([9c6a9d5](https://github.com/pedronastasi/manychat-ai-agent/commit/9c6a9d503dd629fc1cc5dc96894393910b7d40a2))
* include ManyChatResponseError endpoint in spec 022's error-text rule ([505613f](https://github.com/pedronastasi/manychat-ai-agent/commit/505613f71b04b8e99aad145d635d5238adc81b3d))
* narrow 001's price_negotiation trigger and declare onEscalation ([ee05ea7](https://github.com/pedronastasi/manychat-ai-agent/commit/ee05ea7a7ac0f98c707e999f9c07629dc68b11a0))
* record ADRs 0015-0017 for the sales funnel ([cbbec2d](https://github.com/pedronastasi/manychat-ai-agent/commit/cbbec2debaf27b11018c0bbdea426883d761cc57))
* record PR 131 in spec 013 ([8294862](https://github.com/pedronastasi/manychat-ai-agent/commit/8294862075844375e3c7e2263f7a3c84547a6a0c))
* record PR 132 in spec 023 ([b708107](https://github.com/pedronastasi/manychat-ai-agent/commit/b708107e4cbcde068feb054e5231c38c37257370))
* remove domain-specific references from specs ([31f04f8](https://github.com/pedronastasi/manychat-ai-agent/commit/31f04f85ef1bd687ea486aaa4a2c995258272bd8))
* remove domain-specific references from specs ([adf1fe3](https://github.com/pedronastasi/manychat-ai-agent/commit/adf1fe3162dc7fe90412fb6e6fe0b645b4e6ddf2))
* specify 023 — Sales Funnel ([47dd1e6](https://github.com/pedronastasi/manychat-ai-agent/commit/47dd1e6047eb6cb927551cbd5c4d48c4b2ff67c1))
* specify 024 — Contact Read and Free-Text Notes ([d5d3121](https://github.com/pedronastasi/manychat-ai-agent/commit/d5d3121403e6ca6e7ae663a69188805395a98be2))
* specify 025 — In-Window Nudge ([d2b353f](https://github.com/pedronastasi/manychat-ai-agent/commit/d2b353ff428e69e61b07de14942046d1154c522c))
* specify the sales funnel, contact reads, notes and nudges ([8ee5104](https://github.com/pedronastasi/manychat-ai-agent/commit/8ee51044d80fe1c3b242c8d8101b94d1dbd8894c))

## [0.10.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.9.0...manychat-ai-agent-v0.10.0) (2026-10-01)


### Features

* publish config/README.md on the docs site, by name ([7d3d5ac](https://github.com/pedronastasi/manychat-ai-agent/commit/7d3d5acbb24e81956fdec1d8b57ec93bd9602389))
* publish the docs as a site on GitHub Pages (spec 014) ([e963156](https://github.com/pedronastasi/manychat-ai-agent/commit/e9631569318d6cd3cafbe801dc082fa8c98cac7e))
* publish the docs as a site on GitHub Pages (spec 014) ([78d82bc](https://github.com/pedronastasi/manychat-ai-agent/commit/78d82bc12badf1962bcf1d1a5fd17b81b844950c))


### Bug Fixes

* list each README as a sidebar entry, not behind its group heading ([5085310](https://github.com/pedronastasi/manychat-ai-agent/commit/50853101bccc5325b5499311dd7ac39bae556fb5))
* render Mermaid diagrams on the docs site, as GitHub does ([524bd16](https://github.com/pedronastasi/manychat-ai-agent/commit/524bd165a4110464c9f5956daf434eba943451a6))


### Specs and Docs

* date spec 014 by the day it can merge ([75fab11](https://github.com/pedronastasi/manychat-ai-agent/commit/75fab1146c8e550c50ecb047dd493aa0fa632ee9))
* diagram how agent tools work ([707e9ff](https://github.com/pedronastasi/manychat-ai-agent/commit/707e9ff7f113600d1b2929594eed3c281007f94a))
* diagram how agent tools work ([cbc6305](https://github.com/pedronastasi/manychat-ai-agent/commit/cbc6305a52e658f1b6f7fb516917af670e9e5fd4))
* link the docs site from the README with a deploy badge (spec 021) ([31643bc](https://github.com/pedronastasi/manychat-ai-agent/commit/31643bc9cc16d6625aec4e8d6bf4e26a997ffb62))
* link the docs site from the README with a deploy badge (spec 021) ([840f236](https://github.com/pedronastasi/manychat-ai-agent/commit/840f2364c8b4a81aabeebbd3009fa79b69259bb0))
* record PR 110 in spec 012 ([6f623c9](https://github.com/pedronastasi/manychat-ai-agent/commit/6f623c9869ffe0effaa3b77fa18ba68c5f5199e0))
* record the pull request that implements spec 014 ([f5a8f14](https://github.com/pedronastasi/manychat-ai-agent/commit/f5a8f142ca69c5f6fc0fbfc660b00d164780a9e0))


### Dependencies

* **deps:** lock file maintenance ([ca30d12](https://github.com/pedronastasi/manychat-ai-agent/commit/ca30d12e7ad844ecb703a704b75b3dcf663eb20e))
* **deps:** lock file maintenance ([9bf5706](https://github.com/pedronastasi/manychat-ai-agent/commit/9bf570669dd02e9bf35e556fa6f8fc81173ae8ed))
* **deps:** update dependency typescript-eslint to v8.71.0 ([e3d1b7d](https://github.com/pedronastasi/manychat-ai-agent/commit/e3d1b7dd963f64214a03e3a3d2455412abc73097))
* **deps:** update dependency typescript-eslint to v8.71.0 - abandoned ([66054f4](https://github.com/pedronastasi/manychat-ai-agent/commit/66054f45852643bfd5de0c160a0764e88224c45a))
* **deps:** update patch dependencies ([d9d9215](https://github.com/pedronastasi/manychat-ai-agent/commit/d9d9215264a087a64a35fda8677770f2cc72f64f))
* **deps:** update patch dependencies ([9a1c31f](https://github.com/pedronastasi/manychat-ai-agent/commit/9a1c31fe0c68fc6ac90d998d1c4b79bb0a230a87))
* **deps:** update pnpm to v12.8.1 ([6bd804b](https://github.com/pedronastasi/manychat-ai-agent/commit/6bd804b462fd536cf62465f28699d6c8fbe2a7b6))
* **deps:** update pnpm to v12.8.1 ([66bc17f](https://github.com/pedronastasi/manychat-ai-agent/commit/66bc17f3249814f3e4977ed7a0313a4e163243fa))

## [0.9.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.8.1...manychat-ai-agent-v0.9.0) (2026-10-01)


### Features

* implement agent tools (spec 012) ([8018337](https://github.com/pedronastasi/manychat-ai-agent/commit/801833742e89c8b81f2f0360cbf815f09c0c4832))


### Specs and Docs

* explain how agent tools work (spec 012) ([8df85ce](https://github.com/pedronastasi/manychat-ai-agent/commit/8df85ce2e59bc6e48d54075c4df977581e778340))

## [0.8.1](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.8.0...manychat-ai-agent-v0.8.1) (2026-09-28)


### Specs and Docs

* specify moving ManyChat calls onto manychat-sdk (spec 022) ([c5cc136](https://github.com/pedronastasi/manychat-ai-agent/commit/c5cc136368e84476738cb1da9952831b44986e1a))


### Dependencies

* **deps:** update dependency @types/node to v24.19.0 ([cb0187b](https://github.com/pedronastasi/manychat-ai-agent/commit/cb0187b2a5e2a94416acfaaaa3696035790138de))
* **deps:** update dependency @types/node to v24.19.0 ([bc76a52](https://github.com/pedronastasi/manychat-ai-agent/commit/bc76a52507c08f6dcfe82ad45b289619fe6d7e44))
* **deps:** update patch dependencies ([ca6f447](https://github.com/pedronastasi/manychat-ai-agent/commit/ca6f447685f64553e3e64a87ce751f6dc66cdc7c))
* **deps:** update patch dependencies ([cb25a1a](https://github.com/pedronastasi/manychat-ai-agent/commit/cb25a1ac497a655241fffd59fea69154dcaabd5c))

## [0.8.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.7.0...manychat-ai-agent-v0.8.0) (2026-09-27)


### Features

* take issues, questions and conduct reports through forms (spec 021) ([2c76e7b](https://github.com/pedronastasi/manychat-ai-agent/commit/2c76e7b65ffa32539b34e511d691c4131fabaedc))
* take issues, questions and conduct reports through forms (spec 021) ([81fac30](https://github.com/pedronastasi/manychat-ai-agent/commit/81fac302065fb2f33d9c2d67cb8429db9b2e3365))


### Specs and Docs

* mark spec 020 implemented ([220e9ea](https://github.com/pedronastasi/manychat-ai-agent/commit/220e9eab5e9c422789962edf8f3c3b2be8f2ccff))
* mark spec 020 implemented ([f8ab943](https://github.com/pedronastasi/manychat-ai-agent/commit/f8ab943dac3fe0580b0ef6e6473d0a3770cd1443))
* record PR 105 in spec 021 ([aed5794](https://github.com/pedronastasi/manychat-ai-agent/commit/aed579492b1e7c029154d7b900ca1e481b436b39))
* specify the contributor surface ([e7809ec](https://github.com/pedronastasi/manychat-ai-agent/commit/e7809ec8be8ba127388238f017e3efb705666188))
* specify the contributor surface ([ca479b2](https://github.com/pedronastasi/manychat-ai-agent/commit/ca479b299d64048e93df1be6fcbfbaaf28c9d914))
* stop naming the deployment repository in spec 010 ([aa0f6cf](https://github.com/pedronastasi/manychat-ai-agent/commit/aa0f6cf9f6177814a66069ec8c7d8bcb986d45ad))
* stop naming the deployment repository in spec 010 ([481e328](https://github.com/pedronastasi/manychat-ai-agent/commit/481e3286267f5af1cf2822f925ac0a36893db9f6))

## [0.7.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.6.0...manychat-ai-agent-v0.7.0) (2026-09-27)


### Features

* read inbound voice notes, images and videos (spec 020) ([700d2cc](https://github.com/pedronastasi/manychat-ai-agent/commit/700d2cc215984cc588d4279b2a8216fc55173917))
* read inbound voice notes, images and videos (spec 020) ([ea74381](https://github.com/pedronastasi/manychat-ai-agent/commit/ea7438118dc210ef27c921640eff2730ca4e5cfe))


### Bug Fixes

* compare the media host as a parsed hostname, not a substring ([8a44692](https://github.com/pedronastasi/manychat-ai-agent/commit/8a44692162bb02b424e307f3a76bacd3ad653c87))


### Specs and Docs

* specify inbound media (voice notes, images, video) ([b706b3b](https://github.com/pedronastasi/manychat-ai-agent/commit/b706b3bcad467f6090695a81ad9f8933ae87e361))

## [0.6.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.5.3...manychat-ai-agent-v0.6.0) (2026-09-27)


### Features

* bind a contact's history to a token ManyChat holds (spec 019) ([8bd1597](https://github.com/pedronastasi/manychat-ai-agent/commit/8bd15970c9c246891d3e2f6e78458edb0a584b9c))
* bind a contact's history to a token ManyChat holds (spec 019) ([a7799f2](https://github.com/pedronastasi/manychat-ai-agent/commit/a7799f2010bcda594ae5389fa92d64e3180567e5))
* bound history to 30 days and reset the turn cap after 24 hours (spec 018) ([f5cdd44](https://github.com/pedronastasi/manychat-ai-agent/commit/f5cdd442338e6d8239be6fe84b2d4b140eb63883))
* bound history to 30 days and reset the turn cap after 24 hours (spec 018) ([b06f349](https://github.com/pedronastasi/manychat-ai-agent/commit/b06f3490f5c6e6d4bfcbf02fe97f84eb1500dadd))
* enforce inbound request trust (spec 017) ([5056995](https://github.com/pedronastasi/manychat-ai-agent/commit/50569952622a0ecb2b8db1cc4ca2c675aa818cfc))
* enforce inbound request trust (spec 017) ([e29f676](https://github.com/pedronastasi/manychat-ai-agent/commit/e29f676943480dbaa4fc7a7b3ea1f303ecef0c9e))


### Bug Fixes

* encode upsert timestamps through the column ([8a33177](https://github.com/pedronastasi/manychat-ai-agent/commit/8a331774ba9c96684675c1dd3bf1172de11037e3))
* encode upsert timestamps through the column, not sql.param alone ([9bf867f](https://github.com/pedronastasi/manychat-ai-agent/commit/9bf867f447cbd2ee7d054466580af0c26fe4b7f1))
* strip reply fields the model writes into message text ([8fc5421](https://github.com/pedronastasi/manychat-ai-agent/commit/8fc5421c0f79cf86f6b451bc36003a9ec5ffe8ed))
* strip reply fields the model writes into message text ([8edd948](https://github.com/pedronastasi/manychat-ai-agent/commit/8edd94899add71231690044d03d1244cfcf5116d))
* wrap Date values in sql.param() for conversation upsert ([88f0109](https://github.com/pedronastasi/manychat-ai-agent/commit/88f0109a8aa81ac7963e78d2b9153e1cbbfb41ef))
* wrap Date values in sql.param() for conversation upsert ([4738582](https://github.com/pedronastasi/manychat-ai-agent/commit/4738582d967a8276b1cb08480d8191f2d3e971bb))


### Specs and Docs

* explain contact tokens in the README ([edcc2cb](https://github.com/pedronastasi/manychat-ai-agent/commit/edcc2cb6943912af8eb03114d67072aa074a6bcd))
* let a case carry several review criteria, one verdict each ([7fa80e5](https://github.com/pedronastasi/manychat-ai-agent/commit/7fa80e50dbfd61f5f1c41b1b928dd82b373cb1f1))
* record PR 89 in spec 017 ([a9be334](https://github.com/pedronastasi/manychat-ai-agent/commit/a9be334edf895957e9f254890f65d70f160f2ffd))
* record PR 91 in spec 018 ([25963b3](https://github.com/pedronastasi/manychat-ai-agent/commit/25963b3019dd9f7fd41a99657dcc9e88a6bb757b))
* record PR 95 in spec 019 ([4392ee3](https://github.com/pedronastasi/manychat-ai-agent/commit/4392ee3891ba7fcf93f5bfee5c3e98011b328512))
* specify a flag-gated browser test service on the mock model ([b79ac2d](https://github.com/pedronastasi/manychat-ai-agent/commit/b79ac2d587d92a26678055b30a8f7ed681e3b007))
* specify inbound request trust (spec 017, ADRs 0012-0014) ([b9c5518](https://github.com/pedronastasi/manychat-ai-agent/commit/b9c55186ea7c69f5e89164621e1811c48eb5653a))
* specify inbound request trust (spec 017, ADRs 0012-0014) ([d2b30b8](https://github.com/pedronastasi/manychat-ai-agent/commit/d2b30b88fcc5193ae92656fc108af329725388e7))
* specify model-graded evals behind a calibration gate ([c7bd2ab](https://github.com/pedronastasi/manychat-ai-agent/commit/c7bd2ab9092728335685f32966ce389fbff513c4))
* specify model-graded evals behind a calibration gate ([38478ab](https://github.com/pedronastasi/manychat-ai-agent/commit/38478ab1cb7c68d9571d2a9897a4f90c6ea54b78))
* specify the documentation site ([ce6b613](https://github.com/pedronastasi/manychat-ai-agent/commit/ce6b613f21a721498e25d33a2378f244f6a65e10))
* translate leftover Spanish strings to English ([bef7660](https://github.com/pedronastasi/manychat-ai-agent/commit/bef7660ff482d032bb5015088299635cd1c28f01))
* translate leftover Spanish strings to English ([23d2bb9](https://github.com/pedronastasi/manychat-ai-agent/commit/23d2bb98e94e52d35bf740e6f2a76c38f8fda5f8))


### Dependencies

* **deps:** update patch dependencies ([#87](https://github.com/pedronastasi/manychat-ai-agent/issues/87)) ([46d8a11](https://github.com/pedronastasi/manychat-ai-agent/commit/46d8a11a9253457b8eb0b67061e2605a86ce8197))

## [0.5.3](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.5.2...manychat-ai-agent-v0.5.3) (2026-09-24)


### Specs and Docs

* add spec 013 — no verbatim repetition ([e864936](https://github.com/pedronastasi/manychat-ai-agent/commit/e8649365de1e850acc02dc0765e6c7717f89ad90))
* add spec 013 — no verbatim repetition ([e0f5ea2](https://github.com/pedronastasi/manychat-ai-agent/commit/e0f5ea27171b9e626e1a82f303580b68e8c270e4))
* record agent actions per turn and feed them back to the model ([4876c94](https://github.com/pedronastasi/manychat-ai-agent/commit/4876c94192b07e8a9b765c25c60e9a619d201463))
* specify agent tools for ManyChat flows, tags and fields ([9385f22](https://github.com/pedronastasi/manychat-ai-agent/commit/9385f22e01fa07eac28d42a5c972d58f8ef330dc))
* specify agent tools for ManyChat flows, tags and fields ([8e4d604](https://github.com/pedronastasi/manychat-ai-agent/commit/8e4d6049ad182936d1eb23fa41b7615f10a41720))


### Dependencies

* **deps:** update minor dependencies ([b4efac6](https://github.com/pedronastasi/manychat-ai-agent/commit/b4efac6a5f95e95a1394c7ce19d7ea155e300a63))
* **deps:** update minor dependencies ([ac224f5](https://github.com/pedronastasi/manychat-ai-agent/commit/ac224f5a71f9fb2a36be35cff264c576ead39aa3))
* **deps:** update patch dependencies ([#77](https://github.com/pedronastasi/manychat-ai-agent/issues/77)) ([381c0a1](https://github.com/pedronastasi/manychat-ai-agent/commit/381c0a18d36303c76232dcf22070845a8081606f))
* **deps:** update pnpm to v12.6.0 ([025cb26](https://github.com/pedronastasi/manychat-ai-agent/commit/025cb2659c4427b9acaeede30174331880147b04))
* **deps:** update pnpm to v12.6.0 ([0d46f00](https://github.com/pedronastasi/manychat-ai-agent/commit/0d46f00c9de90ab86d9c4f266ecde07cd1ea920e))

## [0.5.2](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.5.1...manychat-ai-agent-v0.5.2) (2026-09-18)


### Dependencies

* **deps:** update dependency @types/node to v24 ([d269787](https://github.com/pedronastasi/manychat-ai-agent/commit/d269787c0103301ba56b280f4cf55a546faf0fa5))
* **deps:** update dependency @types/node to v24 ([cd69d3d](https://github.com/pedronastasi/manychat-ai-agent/commit/cd69d3d87e1969d657a9653f5e92e4b164063100))
* **deps:** update patch dependencies ([e748b59](https://github.com/pedronastasi/manychat-ai-agent/commit/e748b59b438cfce72f76a52ec2ebfe51286fd657))
* **deps:** update patch dependencies ([50207ba](https://github.com/pedronastasi/manychat-ai-agent/commit/50207baf39ecaea1b4e0cd32c4862eebd410863c))

## [0.5.1](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.5.0...manychat-ai-agent-v0.5.1) (2026-09-18)


### Bug Fixes

* never ask the closing question twice ([f9c10b7](https://github.com/pedronastasi/manychat-ai-agent/commit/f9c10b7e0f69d7c43a1496ffb15b19654c19b863))
* never ask the closing question twice ([2c6f897](https://github.com/pedronastasi/manychat-ai-agent/commit/2c6f897fc4bc4224d74d2b10c30de773c35207cf))

## [0.5.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.4.1...manychat-ai-agent-v0.5.0) (2026-09-18)


### Features

* make the closing question a field rather than a hope ([65072d8](https://github.com/pedronastasi/manychat-ai-agent/commit/65072d8dd97632554a4f94d6e68dcdc77af7409e))
* make the closing question a field rather than a hope ([cf7ee19](https://github.com/pedronastasi/manychat-ai-agent/commit/cf7ee19f725e3416c0a1e1e13685d95362c317b9))


### Bug Fixes

* count content lines, and give the suite its own latency budget ([31d4382](https://github.com/pedronastasi/manychat-ai-agent/commit/31d43826f285ce3a6d0b79a4ba05fb775d009b53))
* count content lines, and give the suite its own latency budget ([ae21d99](https://github.com/pedronastasi/manychat-ai-agent/commit/ae21d99bf3b7af61db546e78b43c1bc3be5b8c15))
* ground prices documented in catalog prose ([281613c](https://github.com/pedronastasi/manychat-ai-agent/commit/281613cc07edfa74b20318a85430143e21c3f12d))
* ground prices documented in catalog prose ([8a93597](https://github.com/pedronastasi/manychat-ai-agent/commit/8a935975e305a68b2db91c6dcd50e48c538829e7))
* last Spanish string in an integration test fixture ([c22e82d](https://github.com/pedronastasi/manychat-ai-agent/commit/c22e82dc2511fda88e41cd84750b1bbcdf8daa83))
* omit temperature for models that reject it ([1f934c8](https://github.com/pedronastasi/manychat-ai-agent/commit/1f934c843e661646a157a1acdc96265092e04afd))
* omit temperature for models that reject it ([279d6fb](https://github.com/pedronastasi/manychat-ai-agent/commit/279d6fb66022cd5f5d94c07335339ea4a87b0bf2))
* remove Spanish and real deployment data from test fixtures ([9fd5797](https://github.com/pedronastasi/manychat-ai-agent/commit/9fd5797398955894fb7c6a5ad7bbf6d3c19755be))
* stop discarding every message after the first on WhatsApp ([5e39c07](https://github.com/pedronastasi/manychat-ai-agent/commit/5e39c07b7afa496641fb111df4e2e1b527d50ce8))
* stop discarding every message after the first on WhatsApp ([bdc797e](https://github.com/pedronastasi/manychat-ai-agent/commit/bdc797e4630547597612a9feaede5f49adaed473))


### Specs and Docs

* document EVAL_MAX_LATENCY_MS in .env.example ([2f7cec0](https://github.com/pedronastasi/manychat-ai-agent/commit/2f7cec0db8741a6d4ff2b81f772770ac000a3376))

## [0.4.1](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.4.0...manychat-ai-agent-v0.4.1) (2026-09-17)


### Refactors

* migrate from deprecated generateObject to generateText ([3988740](https://github.com/pedronastasi/manychat-ai-agent/commit/3988740ce567edc1440b7d27bf12b9fa7c146ba6))
* migrate from deprecated generateObject to generateText ([7319a6f](https://github.com/pedronastasi/manychat-ai-agent/commit/7319a6f4a20a62f052727243446a7cc333d0e49e))

## [0.4.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.3.6...manychat-ai-agent-v0.4.0) (2026-09-17)


### Features

* cap reasoning effort, and make a dead model call visible ([c9cb90a](https://github.com/pedronastasi/manychat-ai-agent/commit/c9cb90a21f127f45d1560569e3966db1ca6fff5a))
* cap reasoning effort, and make a dead model call visible ([257f039](https://github.com/pedronastasi/manychat-ai-agent/commit/257f039a05fc84b82739b45c3854ab1637f755d0))


### Bug Fixes

* add serial seq column to turns for deterministic ordering ([7ecf70f](https://github.com/pedronastasi/manychat-ai-agent/commit/7ecf70f28292e9eceb104c3195c77da16ed5d332))
* deterministic turn ordering with serial seq column ([537ec70](https://github.com/pedronastasi/manychat-ai-agent/commit/537ec70a1f12ede6a8b0794ce01ef64c23ca62ce))
* prevent false escalation on short conversational replies ([85af807](https://github.com/pedronastasi/manychat-ai-agent/commit/85af8076fcf3d2b071212761db16e7f441ca8bed))
* prevent false escalation on short conversational replies ([7c4992e](https://github.com/pedronastasi/manychat-ai-agent/commit/7c4992e9157c6322d4c9235a25e7199d907eedc7))
* reload the persona and catalog on SIGHUP ([7293d59](https://github.com/pedronastasi/manychat-ai-agent/commit/7293d59751aca0afd65321cefbbecc7b1de088a1))
* reload the persona and catalog on SIGHUP ([c43222e](https://github.com/pedronastasi/manychat-ai-agent/commit/c43222e44838a68188e43978250303eab6f87107))

## [0.3.6](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.3.5...manychat-ai-agent-v0.3.6) (2026-09-16)


### Bug Fixes

* **docker:** copy pnpm-workspace.yaml into build stage ([89441f6](https://github.com/pedronastasi/manychat-ai-agent/commit/89441f6a5116e58b42918d41ab44fc21371a439d))
* **docker:** copy pnpm-workspace.yaml into build stage ([11d39f5](https://github.com/pedronastasi/manychat-ai-agent/commit/11d39f5ee4209ce1f1e37a2817967ed1e956d8d7))

## [0.3.5](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.3.4...manychat-ai-agent-v0.3.5) (2026-09-16)


### Bug Fixes

* **release:** map chore(deps) to a visible Dependencies changelog section ([0d259eb](https://github.com/pedronastasi/manychat-ai-agent/commit/0d259eb339cc619233877cf9676674ea0b03e99b))
* **release:** map chore(deps) to visible Dependencies section ([571935c](https://github.com/pedronastasi/manychat-ai-agent/commit/571935ccf37939bb6681a2642d12864f528e3314))
* **renovate:** remove semanticCommitType override ([9a29ce4](https://github.com/pedronastasi/manychat-ai-agent/commit/9a29ce4d4726db11c0ea6c11724e3be9537eb6ad))
* **renovate:** remove semanticCommitType override so :semanticCommits preset controls PR prefixes ([566cd84](https://github.com/pedronastasi/manychat-ai-agent/commit/566cd84e6620cc364d6773b1125ff9271d599b2d))


### Dependencies

* **deps:** update dependency ai to v7.0.105 ([c0388d2](https://github.com/pedronastasi/manychat-ai-agent/commit/c0388d28bf8f08879265e06bed262a32f32e5982))
* **deps:** update dependency ai to v7.0.105 ([4a8843b](https://github.com/pedronastasi/manychat-ai-agent/commit/4a8843b7ef27d2512cc42d3aa6583c58278226f3))
* **deps:** update pnpm to v12.4.2 ([c9ea9b4](https://github.com/pedronastasi/manychat-ai-agent/commit/c9ea9b439f500e1fd79e95a76d2a05288f052bad))
* **deps:** update pnpm to v12.4.2 ([c508eef](https://github.com/pedronastasi/manychat-ai-agent/commit/c508eefbfee3757ff392cbf14d7177ae1766ed1e))

## [0.3.4](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.3.3...manychat-ai-agent-v0.3.4) (2026-09-16)


### Bug Fixes

* restore pnpm-workspace.yaml with minimumReleaseAge disabled ([6c96d58](https://github.com/pedronastasi/manychat-ai-agent/commit/6c96d58571d3d8943356e59097a125a4873e2f98))


### Specs and Docs

* add deps prefix to spec 010 changelog table ([d0b7b67](https://github.com/pedronastasi/manychat-ai-agent/commit/d0b7b672e67a5768431ff4ca6847b0d0a650e8d0))

## [0.3.3](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.3.2...manychat-ai-agent-v0.3.3) (2026-09-16)


### Bug Fixes

* regenerate lockfile for pnpm 12 and add workspace config ([67fc8d8](https://github.com/pedronastasi/manychat-ai-agent/commit/67fc8d8fbc1e0f1c3a44b142175175cac5f52243))

## [0.3.2](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.3.1...manychat-ai-agent-v0.3.2) (2026-09-16)


### Bug Fixes

* downgrade to TypeScript 6.0 — typescript-eslint does not support TS 7 ([c26a70d](https://github.com/pedronastasi/manychat-ai-agent/commit/c26a70d49eb54c1f1473ca4818e12c4528445e00))

## [0.3.1](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.3.0...manychat-ai-agent-v0.3.1) (2026-09-16)


### Bug Fixes

* gate release-please to the public repo only ([fa58933](https://github.com/pedronastasi/manychat-ai-agent/commit/fa58933e11787c6c91650d5aac3789115ace160e))
* gate release-please to the public repo only ([b545948](https://github.com/pedronastasi/manychat-ai-agent/commit/b545948228aca002a2ec39683c16fe491e5da610))

## [0.3.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.2.0...manychat-ai-agent-v0.3.0) (2026-09-16)


### Features

* batch dependency updates and auto-merge only patches ([7bfb068](https://github.com/pedronastasi/manychat-ai-agent/commit/7bfb0687c4c1fc577ac48de8d232cf3bfa2835f8))
* batch dependency updates and auto-merge only patches ([d628930](https://github.com/pedronastasi/manychat-ai-agent/commit/d6289304d83587ff0d16ed0f96ad4d1d8eba64dd))


### Specs and Docs

* record the PR that landed specs/011 ([cc0c14a](https://github.com/pedronastasi/manychat-ai-agent/commit/cc0c14ae166b714a376f24193cd9d160ab46358c))

## [0.2.0](https://github.com/pedronastasi/manychat-ai-agent/compare/manychat-ai-agent-v0.1.0...manychat-ai-agent-v0.2.0) (2026-09-16)


### Features

* add Ollama as a local model provider ([1274bac](https://github.com/pedronastasi/manychat-ai-agent/commit/1274bacaa9882db22cc558c7cad7ffcfeb898738))
* add Ollama as a local model provider (specs/007) ([aa1da2f](https://github.com/pedronastasi/manychat-ai-agent/commit/aa1da2f0f5ba078a5ea45260eccea24f779040e1))
* cut releases from a reviewable Release PR ([de2a4c6](https://github.com/pedronastasi/manychat-ai-agent/commit/de2a4c645f5d5c728cd44f175ccee8b3543c4045))
* cut releases from a reviewable Release PR ([d8c4364](https://github.com/pedronastasi/manychat-ai-agent/commit/d8c4364c77d49c52f778367b67f327c227a309ac))
* implement the agent gateway MVP ([63be48a](https://github.com/pedronastasi/manychat-ai-agent/commit/63be48a28c8251d883d356b7a652ac61f3c316b0))
* implement the agent gateway MVP ([aba2203](https://github.com/pedronastasi/manychat-ai-agent/commit/aba2203c7215c1e84634e2f0360bf89452928c18))
* let a tenant carry its own eval suite ([e2b50da](https://github.com/pedronastasi/manychat-ai-agent/commit/e2b50dacc3cfd759fe31a1c5779491caa574e42e))
* let a tenant carry its own eval suite ([704e530](https://github.com/pedronastasi/manychat-ai-agent/commit/704e530c6aa22e836d17b7ffd3ff63ea160e8f93))
* make a spec state whether its behaviour exists yet ([89f653a](https://github.com/pedronastasi/manychat-ai-agent/commit/89f653a60cd90e7192efcefe475c6ffb6915e01a))
* make a spec state whether its behaviour exists yet ([423e318](https://github.com/pedronastasi/manychat-ai-agent/commit/423e318ec6469114060b91eb9959fcc4cdb9d375))
* replace sendContent with flow-based delivery (specs/002) ([0603016](https://github.com/pedronastasi/manychat-ai-agent/commit/0603016d4e4efbf455b4f4fc2aa8a69c8ede0ddf))
* scripted opening on a configured sentinel (specs/001) ([9bc8ff5](https://github.com/pedronastasi/manychat-ai-agent/commit/9bc8ff5c87e9375ec89018da2ee14753cb10258a))
* scripted opening trigger and flow-based delivery ([a4cd0c5](https://github.com/pedronastasi/manychat-ai-agent/commit/a4cd0c5d1800fe398ee8cb094371df2d76f70456))


### Bug Fixes

* green eval:mock on main after [#17](https://github.com/pedronastasi/manychat-ai-agent/issues/17) ([00a50c2](https://github.com/pedronastasi/manychat-ai-agent/commit/00a50c2b23d3a756b4aa6035e3453c03714864df))
* keep MODEL_ABORT_MS armed on the deferred path, record the model ([2089bcc](https://github.com/pedronastasi/manychat-ai-agent/commit/2089bcc7cd1f29adc6178f0b90588506571c12f4))
* mount config into container and update Postgres 18 volume path ([7718a3b](https://github.com/pedronastasi/manychat-ai-agent/commit/7718a3b813f90d2dc5840ed02f704507c5a8b927))


### Refactors

* English throughout, and no customer copy in source ([e3094ee](https://github.com/pedronastasi/manychat-ai-agent/commit/e3094ee83c75de1ddca78b9abb5eb0912a3a5b15))
* English throughout, and no customer copy in source ([8662c05](https://github.com/pedronastasi/manychat-ai-agent/commit/8662c0584d7041f6e74da5ca002d06de241a935c))
* implement ports as classes rather than factory functions ([1738550](https://github.com/pedronastasi/manychat-ai-agent/commit/17385504b22749a00f6aa1b7af1014ad526226e4))
* implement ports as classes rather than factory functions ([36245bd](https://github.com/pedronastasi/manychat-ai-agent/commit/36245bd7c4599a0b920f457ff8a9bea7fb92459b))


### Specs and Docs

* add CLAUDE.md with codebase documentation ([3b94ae4](https://github.com/pedronastasi/manychat-ai-agent/commit/3b94ae4943d9fe835fe36ce68785a3f4547a27af))
* add CLAUDE.md with codebase documentation ([34d24b2](https://github.com/pedronastasi/manychat-ai-agent/commit/34d24b2aee8b4ed1f1b5db64f84c3c9e03d7383b))
* add Docker setup and API walkthrough to README ([8cc50c2](https://github.com/pedronastasi/manychat-ai-agent/commit/8cc50c2c33a05136c55459321dd0970fc3b94c39))
* add the pull request template specified in 006 ([b329490](https://github.com/pedronastasi/manychat-ai-agent/commit/b329490ca49dc49261cfd095df164bf970abb63d))
* close spec 007's unkept promise and verify its claims ([a988eb2](https://github.com/pedronastasi/manychat-ai-agent/commit/a988eb2a2da203593a96b047568b2c4f8ade22fb))
* close spec 007's unkept promise and verify its claims ([0381946](https://github.com/pedronastasi/manychat-ai-agent/commit/0381946cbc4dfdbcbe034e4ea2ed2c3ba2184875))
* link to PGlite in quick-start blurb ([ef25a41](https://github.com/pedronastasi/manychat-ai-agent/commit/ef25a41177e15d120578ba5ea7ab5ee182459e32))
* record classes as the standard for port implementations ([746c874](https://github.com/pedronastasi/manychat-ai-agent/commit/746c874422d56380bc6100c3a4100bc47cfa08d2))
* record the PR that landed specs/009 ([53bdae0](https://github.com/pedronastasi/manychat-ai-agent/commit/53bdae02d67c890e317cc14d27982774295ecf9b))
* remove tenant identity from the published repo ([e24b335](https://github.com/pedronastasi/manychat-ai-agent/commit/e24b335d4965dbef9daff91a6fbbd51d6c2c4715))
* require English in the repository, and no copy in source ([395bcda](https://github.com/pedronastasi/manychat-ai-agent/commit/395bcda2426455a478cbb9c34e54165269e10627))
* specify running a real model locally via Ollama ([2aeb100](https://github.com/pedronastasi/manychat-ai-agent/commit/2aeb100a5d284f5493c1dd008fe2d3df4a930475))
* specify running a real model locally via Ollama ([7fc04ca](https://github.com/pedronastasi/manychat-ai-agent/commit/7fc04ca43e31bf0f8026ca6abf4486f61ba5203d))
* specify tenant eval suites ([faff5af](https://github.com/pedronastasi/manychat-ai-agent/commit/faff5af592282125d3166974aa51997acf2adb0c))
* specify the agent before building it ([095e7a4](https://github.com/pedronastasi/manychat-ai-agent/commit/095e7a472b0940f8e93638a593a0190f9a5062b4))
* specify the release workflow and dependency updates ([d63cdca](https://github.com/pedronastasi/manychat-ai-agent/commit/d63cdca7d595b9684a5eb11d05c14d6ea789f62a))
* specify the release workflow and dependency updates ([3253c49](https://github.com/pedronastasi/manychat-ai-agent/commit/3253c49c85ead6ba41d3ef54660be6a7f45b30a2))
* specify the testing strategy ([8b39203](https://github.com/pedronastasi/manychat-ai-agent/commit/8b392032f858acce1c27cd07ae1c5ae11c8942ee))
* specify what a pull request must say ([beeb226](https://github.com/pedronastasi/manychat-ai-agent/commit/beeb226da1f5e9d3337265696e6c1af902d3e293))
