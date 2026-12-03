# AI-200 Academy: Start the practice project

The Academy helps you decide **what to practice next**. This repository is where
you **build and verify** the Azure AI Document Intelligence Platform yourself.
A correct quiz answer is not evidence that an Azure configuration works.

## First session: W0-01 (20–45 minutes)

1. From the repository root, run `python3 scripts/check_academy_materials.py`.
   It reads local assignments using only the Python standard library. It does
   not install dependencies or create cloud resources.
2. Open [W0-01](exercises/WARMUP.md#w0-01). Answer the prediction question first:
   what should liveness report if the API is running but PostgreSQL is unreachable?
3. Set up the minimal Python project, implement the endpoint, and write one
   behavior test yourself. Deliberately break the contract, observe the test
   fail, restore the behavior, and verify that it passes. Stop before adding a
   database, a worker, or Azure.
4. Record the actual commands, observations, and your explanation in the
   [existing learning log](LEARNING_LOG.md). Update exam coverage only when you
   have evidence for an Azure objective.

The local checker validates links between the coverage table and the 27
assignment headings. Passing it proves nothing about your learning progress,
the application, or Azure availability.

## From the Academy to the repository

| Study week | Academy focus | Build and demonstrate yourself |
|---|---|---|
| 1 | Containerization | Complete [W0–W3](exercises/WARMUP.md) as needed, then [C01–C07](exercises/CONTAINERS.md) for image management, deployment, scaling, and diagnosis. Keep AKS and App Service as separate comparisons. |
| 2 | Data and retrieval | Follow [D01–D12](exercises/DATA_SERVICES.md); start with small synthetic documents and compare one database, index, or cache decision per experiment. |
| 3 | Integration, security, and reliability | Follow [I01–I04](exercises/INTEGRATION.md) and [O01–O04](exercises/OPERATIONS.md); track one document through events, failure signals, and traces. After an error, plan a new variant. |

If the Academy uses short IDs (such as `C1`), look for the zero-padded form
(`C01`) in the repository. Academy IDs `S1`–`S4` for security and observability
map to repository assignments `O01`–`O04`, not to the roadmap's S milestones.

Use the weaker areas from your diagnostic to set the order **within** a week.
Complete essential prerequisites first. If you have demonstrated the skill, skip
the introductory variant but record an independent transfer exercise or
diagnosis. This table does not schedule calendar events.

### Your first Azure experiment

Copy the [Azure lab template](AZURE_LAB_TEMPLATE.md) for exactly one experiment.
Record the region, proposed SKU, access model, budget, duration, and cleanup
beforehand. Use synthetic documents only; keep secrets, real content, and raw
traces out of Git. A budget alert does not stop spending. Start locally or on
paper unless cloud use has been explicitly agreed, and identify any Azure
behavior you have not verified.

### Ask for help without giving away the exercise

Start with a conceptual hint, then ask for direction or official documentation.
Only then ask for diagnostic help or guided resolution. You still own the
implementation and the explanation of the result. See the [mentoring agreement](../AGENTS.md).
