(function () {
    const api = vendetta

    const QUEST_HOOKS_FILE = "modules/quests/native/QuestHooks.native.tsx"
    const REQUIRED_HOOK = "useIsMobileQuestDockRenderedBase"
    const HOOKS = [
        { name: REQUIRED_HOOK, result: false },
        { name: "useIsMobileQuestDockRendered", result: false },
        { name: "useMobileQuestDockHeight", result: 0 },
    ]

    const unpatches = []
    const patchedHooks = new Set()
    let timer = null
    let isActive = false
    let isFinished = false
    let attempts = 0
    let isWarned = false

    const hasHook = (module, hook) => typeof module?.[hook.name] === "function"

    function findHookModule() {
        const byProps = api.metro.findByProps(REQUIRED_HOOK)
        if (byProps && HOOKS.some(hook => hasHook(byProps, hook))) return byProps

        return Object.values(api.metro.modules || {}).find(
            module => module?.__filePath === QUEST_HOOKS_FILE
                && HOOKS.some(hook => hasHook(module.publicModule?.exports, hook)),
        )?.publicModule?.exports ?? null
    }

    function patchHooks(module) {
        HOOKS.forEach(hook => {
            if (patchedHooks.has(hook.name) || !hasHook(module, hook)) return

            try {
                unpatches.push(api.patcher.after(hook.name, module, () => hook.result))
                patchedHooks.add(hook.name)
                api.logger.log(`patched ${hook.name}`)
            } catch (error) {
                api.logger.warn(`failed to patch ${hook.name}`, error)
            }
        })
    }

    function clearTimer() {
        if (timer === null) return
        clearInterval(timer)
        timer = null
    }

    function scan() {
        if (!isActive) return
        attempts++

        const module = findHookModule()
        if (module) patchHooks(module)

        const isDone = patchedHooks.size > 0
            && HOOKS.every(hook => patchedHooks.has(hook.name) || !hasHook(module, hook))

        if (!isDone) {
            if (!isWarned && attempts >= 30) {
                isWarned = true
                api.logger.warn("quest dock hooks not found, still checking")
            }
            return
        }

        isFinished = true
        clearTimer()
        api.logger.log(
            patchedHooks.has(REQUIRED_HOOK)
                ? "quest dock hidden"
                : "quest dock hooks changed, patched what was found",
        )
    }

    function onLoad() {
        if (isActive) return
        isActive = true
        isFinished = false
        attempts = 0
        isWarned = false

        scan()
        if (!isFinished && timer === null) timer = setInterval(scan, 1000)
    }

    function onUnload() {
        isActive = false
        clearTimer()

        unpatches.splice(0).forEach(unpatch => {
            try {
                unpatch()
            } catch (error) {
                api.logger.warn("failed to remove patch", error)
            }
        })

        patchedHooks.clear()
        isFinished = false
        attempts = 0
    }

    return {
        onLoad,
        onUnload,
    }
})()
