param([ValidateSet('Core','Flask','Progress','Frontend','Browser','Static')] [string]$Component)
$ErrorActionPreference = 'Stop'
$base = (Resolve-Path (Join-Path $PSScriptRoot '../../../.local/qa-audit-v100')).Path
$scratch = Join-Path $base 'scratch'
$isolate = @('--rm','--pull','never','--network','none','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges')
$node = '01d566e8d94d'
$browser = 'siare-document-browser:compat'
$runner = Join-Path $PSScriptRoot 'run-node.sh'
function Ensure-Dir([string]$target) { New-Item -ItemType Directory -Force -Path $target | Out-Null }
function Invoke-Docker {
    & docker @args
    if ($LASTEXITCODE -ne 0) { throw "Docker devolvió $LASTEXITCODE." }
}
switch ($Component) {
    Core {
        Ensure-Dir "$scratch/core"
        $runner = Join-Path $PSScriptRoot 'run-core.sh'
        Invoke-Docker run @isolate --memory 1050m --cpus 1.35 --pids-limit 160 --tmpfs /tmp:rw,exec,size=384m `
          --env MAVEN_OPTS='-Xmx280m -XX:ActiveProcessorCount=2 -Duser.home=/tmp' `
          --mount "type=bind,source=$base/src/services/core-api/siare-core,target=/source,readonly" `
          --mount "type=bind,source=$scratch/jacoco-agent.jar,target=/tool/jacoco-agent.jar,readonly" `
          --mount "type=bind,source=$scratch/jacoco-cli.jar,target=/tool/jacoco-cli.jar,readonly" `
          --mount "type=bind,source=$scratch/core,target=/results" --mount "type=bind,source=$runner,target=/run-qa.sh,readonly" `
          siare-h7f-core-verify:c590a90 sh /run-qa.sh | Set-Content -Encoding utf8 "$scratch/core-run.log"
    }
    Flask {
        Ensure-Dir "$scratch/flask"
        Invoke-Docker run @isolate --memory 480m --cpus 1 --pids-limit 80 --tmpfs /tmp:rw,exec,size=100m `
          --mount "type=bind,source=$base/src/services/content-ai,target=/source,readonly" `
          --mount "type=bind,source=$scratch/flask-deps,target=/tools,readonly" `
          --mount "type=bind,source=$scratch/flask,target=/results" -w /source -e PYTHONPATH=/tools -e HOME=/tmp `
          -e COVERAGE_FILE=/tmp/.coverage -e SIARE_REAL_OCR=1 -e OPENBLAS_NUM_THREADS=1 -e OMP_NUM_THREADS=1 `
          siare-h7f-flask-verify:c590a90 sh -c 'python -m coverage run --branch --source=app -m unittest discover -s tests -v; result=$?; python -m coverage json -o /results/coverage.json; python -m coverage xml -o /results/coverage.xml; python -m pip check; exit "$result"' 2>&1 |
          Set-Content -Encoding utf8 "$scratch/flask-run.log"
    }
    Progress {
        Ensure-Dir "$scratch/progress"
        Invoke-Docker run @isolate --memory 320m --cpus .65 --pids-limit 72 --tmpfs /tmp:rw,exec,size=30m `
          --tmpfs /work:rw,exec,size=80m --mount "type=bind,source=$base/src/services/progress-api,target=/source,readonly" `
          --mount "type=bind,source=$scratch/progress-deps,target=/dependencies,readonly" `
          --mount "type=bind,source=$scratch/progress,target=/results" --mount "type=bind,source=$runner,target=/run-qa.sh,readonly" `
          $node sh /run-qa.sh progress
    }
    Frontend {
        Ensure-Dir "$scratch/frontend"
        Invoke-Docker volume create --label io.siare.instance=siare-qa-v100-20261203 siare-qa-v100-20261203_frontend-work | Out-Null
        Invoke-Docker run @isolate --memory 1260m --cpus 1.10 --pids-limit 105 --user 0:0 --tmpfs /tmp:rw,exec,size=95m `
          --mount source=siare-qa-v100-20261203_frontend-work,target=/work `
          --mount "type=bind,source=$base/src/frontend,target=/source,readonly" `
          --mount "type=bind,source=$scratch/frontend-deps,target=/dependencies,readonly" `
          --mount "type=bind,source=$scratch/frontend,target=/results" --mount "type=bind,source=$runner,target=/run-qa.sh,readonly" `
          -e NODE_OPTIONS=--max-old-space-size=850 $browser sh /run-qa.sh frontend
    }
    Browser {
        $runner = Join-Path $PSScriptRoot 'frontend-extra.sh'
        Invoke-Docker run @isolate --memory 1280m --cpus 1.05 --pids-limit 160 --user 0:0 --shm-size 128m `
          --tmpfs /tmp:rw,exec,size=120m --mount source=siare-qa-v100-20261203_frontend-work,target=/work `
          --mount "type=bind,source=$scratch/frontend,target=/results" --mount "type=bind,source=$runner,target=/audit.sh,readonly" `
          -e NODE_OPTIONS=--max-old-space-size=760 $browser sh /audit.sh test
    }
    Static {
        Push-Location "$base/src/services/content-ai"
        try {
            python -m ruff check app wsgi.py --output-format=json --no-cache | Set-Content -Encoding utf8 "$scratch/ruff.json"
            python -m bandit -q -r app wsgi.py -f json -o "$scratch/bandit.json"
        } finally { Pop-Location }
        foreach ($name in @('services/progress-api','frontend')) {
            $label = ($name -split '/')[-1]
            npm.cmd audit --json --ignore-scripts --package-lock-only --prefix "$base/src/$name" |
                Set-Content -Encoding utf8 "$scratch/npm-$label.json"
        }
    }
}
